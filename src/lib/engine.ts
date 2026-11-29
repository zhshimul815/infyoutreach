import type { Db } from "./db";
import { nowIso, q, q1, run, uid } from "./db";
import type { CampaignLeadRow, CampaignRow, ContactRow, MailboxRow, StepRow } from "./rows";
import { parseJson } from "./rows";
import { contactContext, renderTemplate } from "./templating";
import { getCampaignType } from "./campaign-types";
import { LIMITS } from "./config";
import { sendViaMailbox, type RuntimeEnv } from "./providers/index";
import type { OutboundMessage } from "./providers/types";

/* ------------------------------------------------------------------ */
/* Calendar helpers                                                    */
/* ------------------------------------------------------------------ */

export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let added = 0;
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) added++;
  }
  if (days === 0) return d;
  return d;
}

/** Ramp-up ladder (plan §7): linear over 15 days from ~7% to the full cap. */
export function effectiveDailyCap(mailbox: MailboxRow, at: Date = new Date()): number {
  if (!mailbox.ramp_up || !mailbox.ramp_started_at) return mailbox.daily_cap;
  const started = new Date(mailbox.ramp_started_at).getTime();
  const days = Math.floor((at.getTime() - started) / 86_400_000);
  if (days >= 21) return mailbox.daily_cap;
  const fraction = Math.min(1, (days + 1) / 15);
  return Math.max(1, Math.floor(mailbox.daily_cap * fraction));
}

export function mailboxLocalTime(mailbox: MailboxRow, at: Date = new Date()): { hour: number; minute: number; weekday: string; dateKey: string } {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: mailbox.timezone || "UTC",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(at).map((p) => [p.type, p.value]));
  return {
    hour: Number(parts.hour ?? 0),
    minute: Number(parts.minute ?? 0),
    weekday: parts.weekday ?? "",
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function isWithinWindow(mailbox: MailboxRow, at: Date = new Date()): boolean {
  const local = mailboxLocalTime(mailbox, at);
  if (mailbox.weekdays_only && (local.weekday === "Sat" || local.weekday === "Sun")) return false;
  const [sh, sm] = mailbox.window_start.split(":").map(Number);
  const [eh, em] = mailbox.window_end.split(":").map(Number);
  const cur = local.hour * 60 + local.minute;
  return cur >= sh * 60 + sm && cur <= eh * 60 + em;
}

/** Deterministic jitter in seconds for a job id (stable across retries). */
export function jitterSeconds(seed: string, max = 240): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (Math.imul(h, 31) + seed.charCodeAt(i)) | 0;
  return Math.abs(h) % max;
}

/* ------------------------------------------------------------------ */
/* Suppression + cooldown guards                                       */
/* ------------------------------------------------------------------ */

export async function isSuppressed(db: Db, email: string): Promise<boolean> {
  const row = await q1(db, "SELECT id FROM suppressions WHERE email = ?", email.trim().toLowerCase());
  return !!row;
}

export async function suppressEmail(db: Db, email: string, reason: string, source = ""): Promise<void> {
  await run(
    db,
    "INSERT INTO suppressions (id, email, reason, source, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING",
    uid("sup"),
    email.trim().toLowerCase(),
    reason,
    source,
    nowIso(),
  );
}

/** True when the contact was emailed inside the cooldown window (plan §6.2). */
export async function inCooldown(db: Db, contactId: string, days = LIMITS.defaultContactCooldownDays): Promise<boolean> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const row = await q1(
    db,
    "SELECT id FROM messages WHERE contact_id = ? AND direction = 'outbound' AND status IN ('sent','delivered') AND created_at > ? LIMIT 1",
    contactId,
    since,
  );
  return !!row;
}

/* ------------------------------------------------------------------ */
/* Mailbox rails                                                       */
/* ------------------------------------------------------------------ */

export interface RailCheck {
  ok: boolean;
  reason?: string;
}

export async function checkMailboxRails(
  db: Db,
  mailbox: MailboxRow,
  recipientEmail: string,
  campaign: CampaignRow,
  at: Date = new Date(),
): Promise<RailCheck> {
  if (mailbox.status !== "active") return { ok: false, reason: `Mailbox is ${mailbox.status}` };
  if (!isWithinWindow(mailbox, at)) return { ok: false, reason: "Outside the mailbox sending window" };
  const local = mailboxLocalTime(mailbox, at);
  const sentToday = mailbox.sent_today_date === local.dateKey ? mailbox.sent_today : 0;
  if (sentToday >= effectiveDailyCap(mailbox, at)) return { ok: false, reason: "Daily cap reached for this mailbox" };
  const hourAgo = new Date(at.getTime() - 3600_000).toISOString();
  const hourRow = await q1<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM messages WHERE mailbox_id = ? AND direction='outbound' AND created_at > ?",
    mailbox.id,
    hourAgo,
  );
  if ((hourRow?.n ?? 0) >= mailbox.hourly_cap) return { ok: false, reason: "Hourly cap reached for this mailbox" };
  const type = getCampaignType(campaign.type);
  if (type.perDomainCap) {
    const domain = recipientEmail.split("@")[1] ?? "";
    const startOfDay = new Date(at);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const domainRow = await q1<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM messages m JOIN contacts c ON c.id = m.contact_id
       WHERE m.campaign_id = ? AND m.direction='outbound' AND m.created_at > ? AND c.email LIKE ?`,
      campaign.id,
      startOfDay.toISOString(),
      `%@${domain}`,
    );
    if ((domainRow?.n ?? 0) >= 1) return { ok: false, reason: `Per-domain cap: ${domain} already emailed today in this campaign` };
  }
  return { ok: true };
}

/** Pick the rotation mailbox with the most remaining capacity today. */
export async function pickMailbox(
  db: Db,
  campaign: CampaignRow,
  recipientEmail: string,
  at: Date = new Date(),
): Promise<{ mailbox: MailboxRow | null; reason?: string }> {
  const ids = parseJson<string[]>(campaign.mailbox_ids, []);
  if (ids.length === 0) return { mailbox: null, reason: "No mailbox selected for this campaign" };
  const placeholders = ids.map(() => "?").join(",");
  const mailboxes = await q<MailboxRow>(db, `SELECT * FROM mailboxes WHERE id IN (${placeholders})`, ...ids);
  let best: MailboxRow | null = null;
  let bestHeadroom = -1;
  let lastReason = "No mailbox available";
  for (const mb of mailboxes) {
    const rails = await checkMailboxRails(db, mb, recipientEmail, campaign, at);
    if (!rails.ok) {
      lastReason = rails.reason ?? lastReason;
      continue;
    }
    const local = mailboxLocalTime(mb, at);
    const sentToday = mb.sent_today_date === local.dateKey ? mb.sent_today : 0;
    const headroom = effectiveDailyCap(mb, at) - sentToday;
    if (headroom > bestHeadroom) {
      bestHeadroom = headroom;
      best = mb;
    }
  }
  return { mailbox: best, reason: best ? undefined : lastReason };
}

/* ------------------------------------------------------------------ */
/* Enqueue (idempotent, suppression-checked)                           */
/* ------------------------------------------------------------------ */

export function sendIdempotencyKey(campaignId: string, leadId: string, stepPosition: number): string {
  return `${campaignId}:${leadId}:${stepPosition}`;
}

export async function enqueueStep(
  db: Db,
  campaign: CampaignRow,
  lead: CampaignLeadRow,
  stepPosition: number,
  scheduledFor: Date = new Date(),
): Promise<{ enqueued: boolean; reason?: string; jobId?: string }> {
  const contact = await q1<ContactRow>(db, "SELECT * FROM contacts WHERE id = ?", lead.contact_id);
  if (!contact) return { enqueued: false, reason: "Contact not found" };
  if (contact.status === "suppressed" || contact.status === "unsubscribed" || (await isSuppressed(db, contact.email))) {
    await run(db, "UPDATE campaign_leads SET status = 'skipped', updated_at = ? WHERE id = ?", nowIso(), lead.id);
    return { enqueued: false, reason: "Contact is on the suppression list" };
  }
  const key = sendIdempotencyKey(campaign.id, lead.id, stepPosition);
  const existing = await q1(db, "SELECT id FROM send_jobs WHERE idempotency_key = ?", key);
  if (existing) return { enqueued: false, reason: "Already enqueued (idempotency)", jobId: (existing as { id: string }).id };
  const jobId = uid("job");
  const jittered = new Date(scheduledFor.getTime() + jitterSeconds(key) * 1000);
  await run(
    db,
    "INSERT INTO send_jobs (id, idempotency_key, campaign_id, campaign_lead_id, step_position, status, scheduled_for, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)",
    jobId,
    key,
    campaign.id,
    lead.id,
    stepPosition,
    jittered.toISOString(),
    nowIso(),
  );
  await run(
    db,
    "UPDATE campaign_leads SET status = 'queued', current_step = ?, updated_at = ? WHERE id = ?",
    stepPosition,
    nowIso(),
    lead.id,
  );
  return { enqueued: true, jobId };
}

/* ------------------------------------------------------------------ */
/* Rendering a lead's email for a step                                  */
/* ------------------------------------------------------------------ */

export interface RenderedEmail {
  subject: string;
  body: string;
  missing: string[];
  variantId: string | null;
}

export async function renderLeadEmail(
  db: Db,
  campaign: CampaignRow,
  lead: CampaignLeadRow,
  step: StepRow,
): Promise<RenderedEmail> {
  const contact = await q1<ContactRow>(db, "SELECT * FROM contacts WHERE id = ?", lead.contact_id);
  const contactCustom = parseJson<Record<string, unknown>>(contact?.custom, {});
  const leadCustom = parseJson<Record<string, unknown>>(lead.custom, {});
  const custom = { ...contactCustom, ...leadCustom };
  let project: Record<string, unknown> = {};
  if (campaign.project_id) {
    project = (await q1(db, "SELECT * FROM projects WHERE id = ?", campaign.project_id)) ?? {};
  }
  let asset: Record<string, unknown> = {};
  if (campaign.asset_id) {
    asset = (await q1(db, "SELECT * FROM project_assets WHERE id = ?", campaign.asset_id)) ?? {};
  }
  const variants = await q<{ id: string; subject: string; body: string; weight: number }>(
    db,
    "SELECT * FROM campaign_variants WHERE step_id = ? ORDER BY label",
    step.id,
  );
  let subjectTpl = step.subject;
  let bodyTpl = step.body;
  let variantId: string | null = null;
  if (variants.length > 0) {
    // Deterministic variant assignment by lead id (stable across renders).
    let h = 0;
    for (let i = 0; i < lead.id.length; i++) h = (Math.imul(h, 31) + lead.id.charCodeAt(i)) | 0;
    const totalWeight = variants.reduce((s, v) => s + Math.max(1, v.weight), 0);
    let pick = Math.abs(h) % totalWeight;
    for (const v of variants) {
      pick -= Math.max(1, v.weight);
      if (pick < 0) {
        subjectTpl = v.subject || step.subject;
        bodyTpl = v.body || step.body;
        variantId = v.id;
        break;
      }
    }
  }
  if (step.position === (lead.current_step || 0) && lead.personal_subject !== null && lead.personal_subject !== undefined) {
    subjectTpl = lead.personal_subject;
  }
  if (lead.personal_body) bodyTpl = lead.personal_body;
  const ctx = contactContext({
    contact: (contact ?? {}) as unknown as Record<string, unknown>,
    custom,
    campaign: campaign as unknown as Record<string, unknown>,
    project,
    asset,
  });
  ctx.senderName = custom.senderName ?? "";
  const subject = renderTemplate(subjectTpl, ctx, lead.id);
  const body = renderTemplate(bodyTpl, ctx, `${lead.id}:body`);
  return {
    subject: subject.text,
    body: body.text,
    missing: [...new Set([...subject.missing, ...body.missing])],
    variantId,
  };
}

/* ------------------------------------------------------------------ */
/* Processing send jobs                                                */
/* ------------------------------------------------------------------ */

export type SendFn = (
  mailbox: MailboxRow,
  msg: OutboundMessage,
) => Promise<{ providerMessageId: string; threadKey?: string; providerKind: string }>;

export interface ProcessResult {
  processed: number;
  sent: number;
  deferred: number;
  failed: number;
}

export async function processDueJobs(
  db: Db,
  env: RuntimeEnv,
  opts: { limit?: number; sendFn?: SendFn; at?: Date } = {},
): Promise<ProcessResult> {
  const at = opts.at ?? new Date();
  const limit = opts.limit ?? 25;
  const jobs = await q<{
    id: string;
    campaign_id: string;
    campaign_lead_id: string;
    step_position: number;
    attempts: number;
  }>(
    db,
    "SELECT * FROM send_jobs WHERE status = 'pending' AND scheduled_for <= ? ORDER BY scheduled_for LIMIT ?",
    at.toISOString(),
    limit,
  );
  const sendFn: SendFn =
    opts.sendFn ??
    (async (mailbox, msg) => {
      const r = await sendViaMailbox(db, mailbox, env, msg);
      return r;
    });
  let sent = 0;
  let deferred = 0;
  let failed = 0;

  for (const job of jobs) {
    await run(db, "UPDATE send_jobs SET status = 'processing' WHERE id = ?", job.id);
    try {
      const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", job.campaign_id);
      const lead = await q1<CampaignLeadRow>(db, "SELECT * FROM campaign_leads WHERE id = ?", job.campaign_lead_id);
      if (!campaign || !lead || lead.status === "replied" || lead.status === "dropped") {
        await run(db, "UPDATE send_jobs SET status = 'done' WHERE id = ?", job.id);
        continue;
      }
      const contact = await q1<ContactRow>(db, "SELECT * FROM contacts WHERE id = ?", lead.contact_id);
      if (!contact) throw new Error("Contact missing");
      // Suppression is checked AGAIN at send time (plan §8.2).
      if (contact.status === "suppressed" || contact.status === "unsubscribed" || (await isSuppressed(db, contact.email))) {
        await run(db, "UPDATE campaign_leads SET status = 'skipped', updated_at = ? WHERE id = ?", nowIso(), lead.id);
        await run(db, "UPDATE send_jobs SET status = 'done' WHERE id = ?", job.id);
        continue;
      }
      const step = await q1<StepRow>(
        db,
        "SELECT * FROM campaign_steps WHERE campaign_id = ? AND position = ?",
        campaign.id,
        job.step_position,
      );
      if (!step) throw new Error("Campaign step missing");
      if (step.kind === "task") {
        await run(
          db,
          "INSERT INTO tasks (id, title, contact_id, campaign_id, created_at) VALUES (?, ?, ?, ?, ?)",
          uid("tsk"),
          step.task_label || `Follow-up task for ${contact.email}`,
          contact.id,
          campaign.id,
          nowIso(),
        );
        await advanceLeadAfterStep(db, campaign, lead, step, at);
        await run(db, "UPDATE send_jobs SET status = 'done' WHERE id = ?", job.id);
        sent++;
        continue;
      }
      const picked = await pickMailbox(db, campaign, contact.email, at);
      if (!picked.mailbox) {
        // Rails not satisfied (cap/window) — defer, do not fail.
        await run(
          db,
          "UPDATE send_jobs SET status = 'pending', scheduled_for = ?, last_error = ? WHERE id = ?",
          new Date(at.getTime() + 15 * 60_000).toISOString(),
          picked.reason ?? "No mailbox available",
          job.id,
        );
        deferred++;
        continue;
      }
      const mailbox = picked.mailbox;
      const rendered = await renderLeadEmail(db, campaign, lead, step);
      if (rendered.missing.length > 0) {
        await run(
          db,
          "UPDATE campaign_leads SET status = 'pending-review', updated_at = ? WHERE id = ?",
          nowIso(),
          lead.id,
        );
        await run(db, "UPDATE send_jobs SET status = 'dead', last_error = ? WHERE id = ?", `Missing variables: ${rendered.missing.join(", ")}`, job.id);
        failed++;
        continue;
      }
      // Write the message record BEFORE the provider call (plan §3.2).
      const messageId = uid("msg");
      const idem = sendIdempotencyKey(campaign.id, lead.id, step.position);
      const existingMsg = await q1(db, "SELECT id FROM messages WHERE idempotency_key = ?", idem);
      if (existingMsg) {
        await run(db, "UPDATE send_jobs SET status = 'done' WHERE id = ?", job.id);
        continue;
      }
      const signature = mailbox.signature ? `\n\n${mailbox.signature}` : "";
      const unsubscribeUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/unsubscribe/${lead.id}`;
      await run(
        db,
        `INSERT INTO messages (id, campaign_id, campaign_lead_id, step_position, mailbox_id, contact_id, direction, to_email, from_email, subject, body_text, provider, idempotency_key, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'outbound', ?, ?, ?, ?, ?, ?, 'sending', ?)`,
        messageId,
        campaign.id,
        lead.id,
        step.position,
        mailbox.id,
        contact.id,
        contact.email,
        mailbox.email,
        rendered.subject,
        rendered.body + signature,
        mailbox.kind,
        idem,
        nowIso(),
      );
      const outbound: OutboundMessage = {
        from: mailbox.email,
        to: contact.email,
        subject: rendered.subject,
        text: rendered.body + signature,
        headers: {
          "List-Unsubscribe": `<${unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        threadKey: lead.id, // stable per-lead thread anchor where providers accept it
      };
      const result = await sendFn(mailbox, outbound);
      await run(
        db,
        "UPDATE messages SET status = 'sent', provider = ?, provider_message_id = ?, thread_key = ?, sent_at = ? WHERE id = ?",
        result.providerKind,
        result.providerMessageId,
        result.threadKey ?? lead.id,
        nowIso(),
        messageId,
      );
      if (rendered.variantId) {
        await run(db, "UPDATE campaign_variants SET sent = sent + 1 WHERE id = ?", rendered.variantId);
        await run(db, "UPDATE campaign_leads SET variant_id = ? WHERE id = ?", rendered.variantId, lead.id);
      }
      // Mailbox counters
      const local = mailboxLocalTime(mailbox, at);
      const newCount = mailbox.sent_today_date === local.dateKey ? mailbox.sent_today + 1 : 1;
      await run(
        db,
        "UPDATE mailboxes SET sent_today = ?, sent_today_date = ? WHERE id = ?",
        newCount,
        local.dateKey,
        mailbox.id,
      );
      await run(db, "UPDATE contacts SET last_contacted_at = ?, updated_at = ? WHERE id = ?", nowIso(), nowIso(), contact.id);
      await run(
        db,
        "INSERT INTO message_events (id, message_id, contact_id, campaign_id, kind, detail, actor, created_at) VALUES (?, ?, ?, ?, 'sent', ?, 'system', ?)",
        uid("evt"),
        messageId,
        contact.id,
        campaign.id,
        `Step ${step.position + 1} via ${result.providerKind}`,
        nowIso(),
      );
      await advanceLeadAfterStep(db, campaign, lead, step, at);
      await run(db, "UPDATE send_jobs SET status = 'done' WHERE id = ?", job.id);
      sent++;
    } catch (e) {
      const attempts = job.attempts + 1;
      const dead = attempts >= 3;
      await run(
        db,
        "UPDATE send_jobs SET status = ?, attempts = ?, last_error = ? WHERE id = ?",
        dead ? "dead" : "pending",
        attempts,
        e instanceof Error ? e.message : "Send failed",
        job.id,
      );
      if (dead) failed++;
      else deferred++;
    }
  }
  return { processed: jobs.length, sent, deferred, failed };
}

/** After a step is sent: schedule the next step or complete the lead. */
export async function advanceLeadAfterStep(
  db: Db,
  campaign: CampaignRow,
  lead: CampaignLeadRow,
  step: StepRow,
  at: Date,
): Promise<void> {
  const steps = await q<StepRow>(db, "SELECT * FROM campaign_steps WHERE campaign_id = ? ORDER BY position", campaign.id);
  const next = steps.find((s) => s.position === step.position + 1);
  if (!next) {
    await run(
      db,
      "UPDATE campaign_leads SET status = 'completed', outcome = CASE WHEN outcome = '' THEN 'contacted' ELSE outcome END, next_step_at = NULL, last_sent_at = ?, updated_at = ? WHERE id = ?",
      nowIso(),
      nowIso(),
      lead.id,
    );
    return;
  }
  const due = addBusinessDays(at, next.delay_business_days);
  await run(
    db,
    "UPDATE campaign_leads SET status = 'sent', current_step = ?, next_step_at = ?, last_sent_at = ?, updated_at = ? WHERE id = ?",
    step.position,
    due.toISOString(),
    nowIso(),
    nowIso(),
    lead.id,
  );
}

/** Cron tick: enqueue due follow-up steps for leads waiting on a reply. */
export async function scheduleDueFollowUps(db: Db, at: Date = new Date()): Promise<number> {
  const leads = await q<CampaignLeadRow>(
    db,
    "SELECT * FROM campaign_leads WHERE status IN ('sent','paused-ooo') AND next_step_at IS NOT NULL AND next_step_at <= ? LIMIT 100",
    at.toISOString(),
  );
  let enqueued = 0;
  for (const lead of leads) {
    const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", lead.campaign_id);
    if (!campaign || campaign.status === "paused" || campaign.status === "finished") continue;
    const nextPosition = lead.current_step + 1;
    const step = await q1<StepRow>(
      db,
      "SELECT * FROM campaign_steps WHERE campaign_id = ? AND position = ?",
      campaign.id,
      nextPosition,
    );
    if (!step) {
      await run(db, "UPDATE campaign_leads SET status = 'completed', next_step_at = NULL WHERE id = ?", lead.id);
      continue;
    }
    if (step.condition === "opened") {
      const opened = await q1(
        db,
        "SELECT id FROM message_events WHERE campaign_id = ? AND contact_id = ? AND kind = 'open' LIMIT 1",
        campaign.id,
        lead.contact_id,
      );
      if (!opened) {
        await run(db, "UPDATE campaign_leads SET next_step_at = ? WHERE id = ?", addBusinessDays(at, 1).toISOString(), lead.id);
        continue;
      }
    }
    const res = await enqueueStep(db, campaign, lead, nextPosition, at);
    if (res.enqueued) enqueued++;
  }
  return enqueued;
}
