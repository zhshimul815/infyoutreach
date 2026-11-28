"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { nowIso, q, q1, run, uid, audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { enqueueStep, inCooldown, processDueJobs } from "@/lib/engine";
import { getRuntimeEnv } from "@/lib/providers/index";
import { getCampaignType } from "@/lib/campaign-types";
import type { CampaignRow } from "@/lib/rows";

export interface StepInput {
  kind: "email" | "task";
  subject: string;
  body: string;
  delayBusinessDays: number;
  condition: string;
  taskLabel?: string;
  variants?: Array<{ label: string; subject: string; body: string }>;
}

export async function createCampaignAction(input: {
  name: string;
  type: string;
  projectId?: string;
  listId?: string;
  assetId?: string;
  mailboxIds: string[];
  trackOpens: boolean;
  trackClicks: boolean;
  steps: StepInput[];
}): Promise<{ id: string }> {
  const { db, user } = await requireUser();
  const id = uid("cmp");
  await run(
    db,
    `INSERT INTO campaigns (id, project_id, name, type, status, mailbox_ids, list_id, asset_id, track_opens, track_clicks, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.projectId || null,
    input.name.trim(),
    input.type,
    JSON.stringify(input.mailboxIds),
    input.listId || null,
    input.assetId || null,
    input.trackOpens ? 1 : 0,
    input.trackClicks ? 1 : 0,
    user.id,
    nowIso(),
    nowIso(),
  );
  for (const [i, step] of input.steps.entries()) {
    const stepId = uid("stp");
    await run(
      db,
      "INSERT INTO campaign_steps (id, campaign_id, position, kind, subject, body, delay_business_days, condition, task_label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      stepId,
      id,
      i,
      step.kind,
      step.subject,
      step.body,
      step.delayBusinessDays,
      step.condition,
      step.taskLabel ?? "",
      nowIso(),
    );
    for (const v of step.variants ?? []) {
      await run(
        db,
        "INSERT INTO campaign_variants (id, step_id, label, subject, body) VALUES (?, ?, ?, ?, ?)",
        uid("var"),
        stepId,
        v.label,
        v.subject,
        v.body,
      );
    }
  }
  // Attach leads from the chosen list, respecting the cooldown guard.
  if (input.listId) {
    const contacts = await q<{ id: string }>(
      db,
      "SELECT contact_id AS id FROM list_contacts WHERE list_id = ?",
      input.listId,
    );
    for (const c of contacts) {
      const cooled = await inCooldown(db, c.id);
      await run(
        db,
        `INSERT OR IGNORE INTO campaign_leads (id, campaign_id, contact_id, status, outcome, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        uid("led"),
        id,
        c.id,
        cooled ? "skipped" : "pending-review",
        getCampaignType(input.type).pipeline[0],
        nowIso(),
        nowIso(),
      );
    }
  }
  await audit(db, user.id, "campaign.create", "campaign", id, input.name);
  revalidatePath("/app/campaigns");
  return { id };
}

export async function addLeadsFromListAction(campaignId: string, listId: string) {
  const { db } = await requireUser();
  const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", campaignId);
  if (!campaign || !listId) return;
  const contacts = await q<{ id: string }>(db, "SELECT contact_id AS id FROM list_contacts WHERE list_id = ?", listId);
  for (const c of contacts) {
    const cooled = await inCooldown(db, c.id);
    await run(
      db,
      "INSERT OR IGNORE INTO campaign_leads (id, campaign_id, contact_id, status, outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      uid("led"),
      campaignId,
      c.id,
      cooled ? "skipped" : "pending-review",
      getCampaignType(campaign.type).pipeline[0],
      nowIso(),
      nowIso(),
    );
  }
  revalidatePath(`/app/campaigns/${campaignId}`);
}

export async function setCampaignStatusAction(campaignId: string, status: string) {
  const { db, user } = await requireUser();
  await run(db, "UPDATE campaigns SET status = ?, updated_at = ? WHERE id = ?", status, nowIso(), campaignId);
  await audit(db, user.id, `campaign.${status}`, "campaign", campaignId);
  revalidatePath(`/app/campaigns/${campaignId}`);
  revalidatePath("/app/campaigns");
}

export async function deleteCampaignAction(campaignId: string) {
  const { db, user } = await requireUser();
  await run(db, "DELETE FROM send_jobs WHERE campaign_id = ?", campaignId);
  await run(db, "DELETE FROM campaign_leads WHERE campaign_id = ?", campaignId);
  await run(db, "DELETE FROM campaign_steps WHERE campaign_id = ?", campaignId);
  await run(db, "DELETE FROM campaigns WHERE id = ?", campaignId);
  await audit(db, user.id, "campaign.delete", "campaign", campaignId);
  revalidatePath("/app/campaigns");
  redirect("/app/campaigns");
}

/* ------------------------------------------------------------------ */
/* Review queue                                                        */
/* ------------------------------------------------------------------ */

export async function reviewApproveAction(leadId: string) {
  const { db } = await requireUser();
  const lead = await q1<{ id: string; campaign_id: string }>(db, "SELECT * FROM campaign_leads WHERE id = ?", leadId);
  if (!lead) return;
  const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", lead.campaign_id);
  if (!campaign) return;
  await run(db, "UPDATE campaign_leads SET status = 'approved', updated_at = ? WHERE id = ?", nowIso(), leadId);
  const fullLead = await q1(db, "SELECT * FROM campaign_leads WHERE id = ?", leadId);
  await enqueueStep(db, campaign, fullLead as never, 0);
  revalidatePath("/app/review");
  revalidatePath(`/app/campaigns/${campaign.id}`);
}

export async function reviewApproveAllAction(campaignId: string) {
  const { db } = await requireUser();
  const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", campaignId);
  if (!campaign) return;
  const leads = await q(db, "SELECT * FROM campaign_leads WHERE campaign_id = ? AND status = 'pending-review'", campaignId);
  for (const lead of leads) {
    await run(db, "UPDATE campaign_leads SET status = 'approved', updated_at = ? WHERE id = ?", nowIso(), (lead as { id: string }).id);
    await enqueueStep(db, campaign, lead as never, 0);
  }
  if (campaign.status === "draft") {
    await run(db, "UPDATE campaigns SET status = 'sending', updated_at = ? WHERE id = ?", nowIso(), campaignId);
  }
  revalidatePath("/app/review");
}

export async function reviewSkipAction(leadId: string) {
  const { db } = await requireUser();
  await run(db, "UPDATE campaign_leads SET status = 'skipped', updated_at = ? WHERE id = ?", nowIso(), leadId);
  revalidatePath("/app/review");
}

export async function reviewEditAction(leadId: string, subject: string, body: string) {
  const { db } = await requireUser();
  await run(
    db,
    "UPDATE campaign_leads SET personal_subject = ?, personal_body = ?, updated_at = ? WHERE id = ?",
    subject,
    body,
    nowIso(),
    leadId,
  );
  revalidatePath("/app/review");
}

export async function reviewSendNowAction(leadId: string) {
  const { db } = await requireUser();
  await reviewApproveAction(leadId);
  // "Send now" means now: pull this lead's pending job forward past the
  // anti-burst jitter that bulk sends keep.
  await run(
    db,
    "UPDATE send_jobs SET scheduled_for = ? WHERE campaign_lead_id = ? AND status = 'pending'",
    nowIso(),
    leadId,
  );
  await processDueJobs(db, await getRuntimeEnv(), { limit: 10 });
  revalidatePath("/app/review");
  revalidatePath("/app");
}

/* ------------------------------------------------------------------ */
/* Dead-lead workflow (plan §8.3)                                      */
/* ------------------------------------------------------------------ */

export async function deadLeadFixEmailAction(leadId: string, newEmail: string) {
  const { db, user } = await requireUser();
  const lead = await q1<{ contact_id: string; campaign_id: string }>(db, "SELECT * FROM campaign_leads WHERE id = ?", leadId);
  if (!lead) return;
  const email = newEmail.trim().toLowerCase();
  // Point the contact at the corrected address (keeping history on the contact).
  await run(db, "UPDATE contacts SET email = ?, status = 'active', verification_status = 'unknown', updated_at = ? WHERE id = ?", email, nowIso(), lead.contact_id);
  await run(db, "DELETE FROM suppressions WHERE email = ?", email);
  const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", lead.campaign_id);
  await run(
    db,
    "UPDATE campaign_leads SET status = 'approved', drop_reason = '', personal_subject = NULL, personal_body = NULL, updated_at = ? WHERE id = ?",
    nowIso(),
    leadId,
  );
  if (campaign) {
    const fullLead = await q1(db, "SELECT * FROM campaign_leads WHERE id = ?", leadId);
    // Fresh idempotency namespace for the retry: clear the old step-0 job/message keys.
    await run(db, "DELETE FROM send_jobs WHERE campaign_lead_id = ? AND step_position = 0", leadId);
    await run(db, "UPDATE messages SET idempotency_key = NULL WHERE campaign_lead_id = ? AND step_position = 0", leadId);
    await enqueueStep(db, campaign, fullLead as never, 0);
  }
  await audit(db, user.id, "lead.dead.fix", "campaign_lead", leadId, email);
  revalidatePath("/app/review");
}

export async function deadLeadDropAction(leadId: string, reason: string) {
  const { db, user } = await requireUser();
  await run(
    db,
    "UPDATE campaign_leads SET status = 'dropped', drop_reason = ?, next_step_at = NULL, updated_at = ? WHERE id = ?",
    reason || "Dropped from the delivery report",
    nowIso(),
    leadId,
  );
  await audit(db, user.id, "lead.dead.drop", "campaign_lead", leadId, reason);
  revalidatePath("/app/review");
}

export async function setLeadOutcomeAction(leadId: string, outcome: string) {
  const { db } = await requireUser();
  await run(db, "UPDATE campaign_leads SET outcome = ?, updated_at = ? WHERE id = ?", outcome, nowIso(), leadId);
  revalidatePath("/app/links");
  revalidatePath("/app/review");
}

/** BYOK AI-drafted personalisation for one lead (plan §8.2). Returns null when no AI is configured. */
export async function aiDraftPersonalisationAction(leadId: string): Promise<{ body: string } | null> {
  const { db } = await requireUser();
  const lead = await q1<{ campaign_id: string; contact_id: string }>(
    db,
    "SELECT * FROM campaign_leads WHERE id = ?",
    leadId,
  );
  if (!lead) return null;
  const contact = await q1<{ email: string; name: string; website: string; company: string; custom: string }>(
    db,
    "SELECT * FROM contacts WHERE id = ?",
    lead.contact_id,
  );
  const step = await q1<{ body: string }>(
    db,
    "SELECT body FROM campaign_steps WHERE campaign_id = ? AND position = 0",
    lead.campaign_id,
  );
  if (!contact || !step) return null;
  const { getAiConfig, aiDraftPersonalisation } = await import("@/lib/ai");
  const config = await getAiConfig(db);
  if (!config) return null;
  const context = [
    `Recipient: ${contact.name || contact.email} (${contact.email})`,
    contact.website ? `Website: ${contact.website}` : "",
    contact.company ? `Company: ${contact.company}` : "",
    contact.custom && contact.custom !== "{}" ? `Prospect notes: ${contact.custom}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const body = await aiDraftPersonalisation(config, step.body, context);
  if (!body) return null;
  await run(
    db,
    "UPDATE campaign_leads SET personal_body = ?, updated_at = ? WHERE id = ?",
    body,
    nowIso(),
    leadId,
  );
  revalidatePath("/app/review");
  return { body };
}

export async function processQueueAction() {
  const { db } = await requireUser();
  const result = await processDueJobs(db, await getRuntimeEnv(), { limit: 50 });
  revalidatePath("/app");
  revalidatePath("/app/campaigns");
  return result;
}
