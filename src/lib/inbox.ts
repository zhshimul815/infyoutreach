import type { Db } from "./db";
import { nowIso, q1, run, uid, notify } from "./db";
import type { InboundEvent } from "./providers/types";
import { suppressEmail } from "./engine";
import { dispatchWebhookEvent } from "./webhooks-out";

/* ------------------------------------------------------------------ */
/* Rule-based classification (plan §9)                                 */
/* ------------------------------------------------------------------ */

export type Classification =
  | "interested"
  | "not-interested"
  | "neutral"
  | "referral"
  | "ooo"
  | "bounce"
  | "unsubscribe";

const OOO_PATTERNS = [
  /out of office/i,
  /out-of-office/i,
  /on (annual )?leave/i,
  /on vacation/i,
  /away from (the )?office/i,
  /limited (access to )?email/i,
  /maternity leave|paternity leave/i,
  /currently (away|out)/i,
];

const UNSUB_PATTERNS = [/unsubscribe/i, /remove me/i, /stop emailing/i, /opt[- ]?out/i, /take me off/i];
const NOT_INTERESTED_PATTERNS = [
  /not interested/i,
  /no thanks/i,
  /no,? thank you/i,
  /don'?t (contact|email) (me|us)/i,
  /not a fit/i,
  /we (already|don'?t) (have|need)/i,
  /please stop/i,
];
const REFERRAL_PATTERNS = [/you should (talk|speak|contact)/i, /better person/i, /cc'?ing/i, /looping in/i, /forwarding (this|your)/i, /not (my|the right)/i];
const INTERESTED_PATTERNS = [
  /interested/i,
  /sounds good/i,
  /send (me|over|through)/i,
  /happy to/i,
  /let'?s (talk|chat|discuss|do)/i,
  /yes[,. ]/i,
  /go ahead/i,
  /book a (call|time)/i,
  /when (are|is)/i,
];

export function isBounceMessage(from: string, subject: string, body: string): boolean {
  const hay = `${from}\n${subject}\n${body.slice(0, 500)}`;
  return /mailer-daemon|postmaster@/i.test(from) ||
    /delivery (status notification|has failed)|undeliverable|mail delivery failed|returned mail|failure notice/i.test(hay);
}

export function classifyReply(subject: string, body: string): Classification {
  const hay = `${subject}\n${body}`;
  if (UNSUB_PATTERNS.some((p) => p.test(hay))) return "unsubscribe";
  if (OOO_PATTERNS.some((p) => p.test(hay))) return "ooo";
  if (NOT_INTERESTED_PATTERNS.some((p) => p.test(hay))) return "not-interested";
  if (REFERRAL_PATTERNS.some((p) => p.test(hay))) return "referral";
  if (INTERESTED_PATTERNS.some((p) => p.test(hay))) return "interested";
  return "neutral";
}

/** Parse an OOO return date ("back on 12 May", "returning 2026-06-01", "until June 12"). */
export function parseOooReturnDate(body: string, at: Date = new Date()): Date | null {
  const iso = body.match(/(20\d{2})-(\d{2})-(\d{2})/);
  if (iso) {
    const d = new Date(`${iso[1]}-${iso[2]}-${iso[3]}T09:00:00Z`);
    if (d.getTime() > at.getTime()) return d;
  }
  const months: Record<string, number> = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6,
    august: 7, september: 8, october: 9, november: 10, december: 11,
    jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
  };
  const named = body.match(/(?:back|return|until|from)[^.\n]{0,30}?(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)/i);
  if (named) {
    const day = Number(named[1]);
    const month = months[named[2].toLowerCase()];
    let year = at.getUTCFullYear();
    let d = new Date(Date.UTC(year, month, day, 9));
    if (d.getTime() < at.getTime() - 30 * 86_400_000) d = new Date(Date.UTC(++year, month, day, 9));
    if (d.getTime() > at.getTime()) return d;
  }
  const namedAlt = body.match(/(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})/i);
  if (namedAlt) {
    const month = months[namedAlt[1].toLowerCase()];
    const day = Number(namedAlt[2]);
    let year = at.getUTCFullYear();
    let d = new Date(Date.UTC(year, month, day, 9));
    if (d.getTime() < at.getTime() - 30 * 86_400_000) d = new Date(Date.UTC(++year, month, day, 9));
    if (d.getTime() > at.getTime()) return d;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Ingestion: normalise every inbound path into messages + events      */
/* ------------------------------------------------------------------ */

export async function ingestInboundEvent(
  db: Db,
  mailboxId: string | null,
  event: InboundEvent,
): Promise<{ handled: boolean; kind: string }> {
  const email = event.email.trim().toLowerCase();
  const contact = await q1<{ id: string; email: string }>(db, "SELECT * FROM contacts WHERE email = ?", email);

  // Bounces/complaints/unsubscribes can arrive by webhook without a contact match path.
  if (event.kind === "bounce-hard" || event.kind === "bounce-soft") {
    const outbound = event.providerMessageId
      ? await q1<{ id: string; campaign_lead_id: string | null; campaign_id: string | null; contact_id: string | null }>(
          db,
          "SELECT * FROM messages WHERE provider_message_id = ? AND direction = 'outbound'",
          event.providerMessageId,
        )
      : null;
    const leadId = outbound?.campaign_lead_id;
    if (outbound) {
      await run(db, "UPDATE messages SET status = ? WHERE id = ?", event.kind, outbound.id);
    }
    if (leadId && event.kind === "bounce-hard") {
      await run(
        db,
        "UPDATE campaign_leads SET status = 'dead', drop_reason = ?, next_step_at = NULL, updated_at = ? WHERE id = ?",
        event.reason ?? "Hard bounce",
        nowIso(),
        leadId,
      );
    }
    if (contact && event.kind === "bounce-hard") {
      await run(db, "UPDATE contacts SET status = 'bounced', updated_at = ? WHERE id = ?", nowIso(), contact.id);
      await suppressEmail(db, email, "hard-bounce", "provider webhook");
    }
    if (mailboxId) {
      await run(db, "UPDATE mailboxes SET bounce_count = bounce_count + 1 WHERE id = ?", mailboxId);
      await maybeAutoPauseMailbox(db, mailboxId);
    }
    await run(
      db,
      "INSERT INTO message_events (id, message_id, contact_id, campaign_id, kind, detail, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, 'system', ?)",
      uid("evt"),
      outbound?.id ?? null,
      outbound?.contact_id ?? contact?.id ?? null,
      outbound?.campaign_id ?? null,
      event.kind,
      event.reason ?? "",
      nowIso(),
    );
    if (event.kind === "bounce-hard") {
      await dispatchWebhookEvent(db, "email.bounced", { email, reason: event.reason ?? "", campaignId: outbound?.campaign_id });
    }
    return { handled: true, kind: event.kind };
  }

  if (event.kind === "complaint") {
    if (mailboxId) {
      await run(db, "UPDATE mailboxes SET complaint_count = complaint_count + 1 WHERE id = ?", mailboxId);
      await maybeAutoPauseMailbox(db, mailboxId);
    }
    return { handled: true, kind: "complaint" };
  }

  if (event.kind === "delivered" || event.kind === "open") {
    if (event.providerMessageId) {
      const outbound = await q1<{ id: string; campaign_id: string | null; contact_id: string | null }>(
        db,
        "SELECT * FROM messages WHERE provider_message_id = ? AND direction = 'outbound'",
        event.providerMessageId,
      );
      if (outbound && event.kind === "delivered") {
        await run(db, "UPDATE messages SET status = 'delivered' WHERE id = ? AND status = 'sent'", outbound.id);
      }
      if (outbound && event.kind === "open") {
        await run(
          db,
          "INSERT INTO message_events (id, message_id, contact_id, campaign_id, kind, detail, actor, created_at) VALUES (?, ?, ?, ?, 'open', '', 'system', ?)",
          uid("evt"),
          outbound.id,
          outbound.contact_id,
          outbound.campaign_id,
          nowIso(),
        );
      }
    }
    return { handled: true, kind: event.kind };
  }

  if (event.kind === "unsubscribe") {
    await suppressEmail(db, email, "unsubscribe", "provider webhook");
    if (contact) await cancelContactLeads(db, contact.id, "unsubscribed");
    return { handled: true, kind: "unsubscribe" };
  }

  // Reply path (from mailbox polling).
  const subject = event.subject ?? "";
  const body = event.bodyText ?? "";
  const bounce = isBounceMessage(email, subject, body);
  if (bounce) {
    return ingestInboundEvent(db, mailboxId, {
      kind: "bounce-hard",
      email,
      reason: "Bounce notification received in mailbox (DSN)",
      providerMessageId: event.providerMessageId,
    });
  }
  const classification = classifyReply(subject, body);

  // Find the lead this reply belongs to: most recent active lead for the contact.
  const lead = contact
    ? await q1<{ id: string; campaign_id: string; status: string }>(
        db,
        `SELECT * FROM campaign_leads WHERE contact_id = ? AND status IN ('sent','queued','paused-ooo','completed')
         ORDER BY updated_at DESC LIMIT 1`,
        contact.id,
      )
    : null;

  const threadKey = event.threadKey ?? lead?.id ?? uid("thr");
  const messageId = uid("msg");
  await run(
    db,
    `INSERT INTO messages (id, campaign_id, campaign_lead_id, mailbox_id, contact_id, direction, to_email, from_email, subject, body_text, provider_message_id, thread_key, status, classification, created_at)
     VALUES (?, ?, ?, ?, ?, 'inbound', ?, ?, ?, ?, ?, ?, 'received', ?, ?)`,
    messageId,
    lead?.campaign_id ?? null,
    lead?.id ?? null,
    mailboxId,
    contact?.id ?? null,
    "",
    email,
    subject,
    body,
    event.messageId ?? event.providerMessageId ?? "",
    threadKey,
    classification,
    nowIso(),
  );
  await run(
    db,
    `INSERT INTO threads (id, thread_key, campaign_id, contact_id, mailbox_id, subject, last_message_at, unread, classification)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(thread_key) DO UPDATE SET last_message_at = excluded.last_message_at, unread = threads.unread + 1, classification = excluded.classification, status = 'open'`,
    uid("thr"),
    threadKey,
    lead?.campaign_id ?? null,
    contact?.id ?? null,
    mailboxId,
    subject,
    nowIso(),
    classification,
  );

  if (classification === "unsubscribe" && contact) {
    await suppressEmail(db, email, "unsubscribe", "reply");
    await cancelContactLeads(db, contact.id, "unsubscribed");
  } else if (lead) {
    if (classification === "ooo") {
      const resume = parseOooReturnDate(body) ?? new Date(Date.now() + 5 * 86_400_000);
      await run(
        db,
        "UPDATE campaign_leads SET status = 'paused-ooo', next_step_at = ?, updated_at = ? WHERE id = ?",
        resume.toISOString(),
        nowIso(),
        lead.id,
      );
    } else {
      // Any real reply pauses the sequence (plan §9).
      await run(
        db,
        "UPDATE campaign_leads SET status = 'replied', outcome = CASE WHEN outcome IN ('','prospect','pitched','contacted') THEN 'replied' ELSE outcome END, next_step_at = NULL, updated_at = ? WHERE id = ?",
        nowIso(),
        lead.id,
      );
      await run(db, "DELETE FROM send_jobs WHERE campaign_lead_id = ? AND status = 'pending'", lead.id);
    }
    await run(
      db,
      "INSERT INTO message_events (id, message_id, contact_id, campaign_id, kind, detail, actor, created_at) VALUES (?, ?, ?, ?, 'reply', ?, 'system', ?)",
      uid("evt"),
      messageId,
      contact?.id ?? null,
      lead.campaign_id,
      classification,
      nowIso(),
    );
    // Variant reply counters feed A/B results.
    const outbound = await q1<{ variant_id: string | null }>(
      db,
      "SELECT variant_id FROM campaign_leads WHERE id = ?",
      lead.id,
    );
    if (outbound?.variant_id) {
      await run(db, "UPDATE campaign_variants SET replies = replies + 1 WHERE id = ?", outbound.variant_id);
    }
  }

  await notify(db, "reply", `New reply from ${email}`, subject, "/app/inbox");
  await dispatchWebhookEvent(db, "reply.received", {
    email,
    subject,
    classification,
    campaignId: lead?.campaign_id ?? null,
  });
  return { handled: true, kind: "reply" };
}

async function cancelContactLeads(db: Db, contactId: string, status: string): Promise<void> {
  await run(
    db,
    "UPDATE campaign_leads SET status = ?, next_step_at = NULL, updated_at = ? WHERE contact_id = ? AND status IN ('sent','queued','draft','pending-review','approved','paused-ooo')",
    status,
    nowIso(),
    contactId,
  );
  await run(
    db,
    "DELETE FROM send_jobs WHERE campaign_lead_id IN (SELECT id FROM campaign_leads WHERE contact_id = ?) AND status = 'pending'",
    contactId,
  );
  await run(db, "UPDATE contacts SET status = 'unsubscribed', updated_at = ? WHERE id = ?", nowIso(), contactId);
}

/** Auto-pause a mailbox whose bounce rate crosses the plan §7 threshold. */
export async function maybeAutoPauseMailbox(db: Db, mailboxId: string): Promise<void> {
  const row = await q1<{ sent: number; bounces: number }>(
    db,
    `SELECT
       (SELECT COUNT(*) FROM messages WHERE mailbox_id = ? AND direction = 'outbound' AND status IN ('sent','delivered','bounced-hard','bounced-soft')) AS sent,
       (SELECT COUNT(*) FROM messages WHERE mailbox_id = ? AND direction = 'outbound' AND status IN ('bounced-hard','bounced-soft')) AS bounces`,
    mailboxId,
    mailboxId,
  );
  if (row && row.sent >= 25 && row.bounces / Math.max(1, row.sent) > 0.04) {
    await run(
      db,
      "UPDATE mailboxes SET status = 'paused', health_note = ? WHERE id = ? AND status = 'active'",
      `Auto-paused: bounce rate above 4% (${row.bounces}/${row.sent}). Check the list quality before resuming.`,
      mailboxId,
    );
    await notify(db, "bounce-spike", "Mailbox auto-paused", "Bounce rate crossed 4%.", "/app/mailboxes");
  }
}
