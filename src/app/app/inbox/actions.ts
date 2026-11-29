"use server";
import { revalidatePath } from "next/cache";
import { nowIso, q1, run, uid } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { pollMailbox, sendViaMailbox } from "@/lib/providers/index";
import { getRuntimeEnv } from "@/lib/providers/index";
import type { MailboxRow } from "@/lib/rows";

export async function replyToThreadAction(threadId: string, body: string) {
  const { db, user } = await requireUser();
  const thread = await q1<{ id: string; thread_key: string; mailbox_id: string | null; contact_id: string | null; campaign_id: string | null; subject: string }>(
    db,
    "SELECT * FROM threads WHERE id = ?",
    threadId,
  );
  if (!thread?.mailbox_id) throw new Error("This thread has no mailbox to reply from.");
  const mailbox = await q1<MailboxRow>(db, "SELECT * FROM mailboxes WHERE id = ?", thread.mailbox_id);
  const contact = thread.contact_id
    ? await q1<{ email: string }>(db, "SELECT email FROM contacts WHERE id = ?", thread.contact_id)
    : null;
  if (!mailbox || !contact) throw new Error("Missing mailbox or contact for this thread.");
  const env = await getRuntimeEnv();
  const subject = thread.subject.startsWith("Re:") ? thread.subject : `Re: ${thread.subject}`;
  const result = await sendViaMailbox(db, mailbox, env, {
    from: mailbox.email,
    to: contact.email,
    subject,
    text: body,
  });
  await run(
    db,
    `INSERT INTO messages (id, thread_key, campaign_id, contact_id, mailbox_id, direction, subject, body_text, provider_message_id, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'outbound', ?, ?, ?, 'sent', ?)`,
    uid("msg"),
    thread.thread_key,
    thread.campaign_id,
    thread.contact_id,
    mailbox.id,
    subject,
    body,
    result.providerMessageId,
    nowIso(),
  );
  await run(db, "UPDATE threads SET status = 'open', last_message_at = ? WHERE id = ?", nowIso(), threadId);
  await run(db, "UPDATE mailboxes SET sent_today = sent_today + 1 WHERE id = ?", mailbox.id);
  void user;
  revalidatePath("/app/inbox");
}

const THREAD_STATUSES = new Set(["open", "snoozed", "closed"]);
export async function setThreadStatusAction(threadId: string, status: string) {
  const { db } = await requireUser();
  // Outcome buttons (interested / won / not-interested …) set the classification;
  // lifecycle values (open / snoozed / closed) set the thread status.
  if (THREAD_STATUSES.has(status)) {
    await run(db, "UPDATE threads SET status = ? WHERE id = ?", status, threadId);
  } else {
    await run(db, "UPDATE threads SET classification = ? WHERE id = ?", status, threadId);
  }
  revalidatePath("/app/inbox");
}

export async function snoozeThreadAction(threadId: string, days: number) {
  const { db } = await requireUser();
  void days; // threads carry no snooze-until column; snooze is a status the user clears from the inbox.
  await run(db, "UPDATE threads SET status = 'snoozed' WHERE id = ?", threadId);
  revalidatePath("/app/inbox");
}

export async function assignThreadAction(threadId: string, userId: string) {
  const { db } = await requireUser();
  await run(db, "UPDATE threads SET assigned_to = ? WHERE id = ?", userId || null, threadId);
  revalidatePath("/app/inbox");
}

export async function pollInboxAction() {
  const { db } = await requireUser();
  const { q, run } = await import("@/lib/db");
  const { ingestInboundEvent } = await import("@/lib/inbox");
  const mailboxes = await q<MailboxRow>(
    db,
    "SELECT * FROM mailboxes WHERE status = 'active' AND kind IN ('gmail','outlook','smtp')",
  );
  const env = await getRuntimeEnv();
  let events = 0;
  for (const m of mailboxes) {
    try {
      const result = await pollMailbox(db, m, env);
      for (const event of result.events) {
        await ingestInboundEvent(db, m.id, event);
        events++;
      }
      if (result.cursor && result.cursor !== m.poll_cursor) {
        await run(db, "UPDATE mailboxes SET poll_cursor = ? WHERE id = ?", result.cursor, m.id);
      }
    } catch {
      /* one bad mailbox never breaks the sweep */
    }
  }
  revalidatePath("/app/inbox");
  return { events };
}
