"use server";
import { revalidatePath } from "next/cache";
import { nowIso, q1, run, uid, audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { getRuntimeEnv, testMailbox } from "@/lib/providers/index";
import type { MailboxRow } from "@/lib/rows";

/** Create an API-provider mailbox (Resend/SES/Brevo/MailerSend/Cloudflare). */
export async function createProviderMailboxAction(formData: FormData) {
  const { db, user } = await requireUser();
  const kind = String(formData.get("kind") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  const credentialsRaw = String(formData.get("credentials") ?? "").trim();
  if (!kind || !email || !credentialsRaw) return;
  let credentials: Record<string, string> = {};
  try {
    credentials = JSON.parse(credentialsRaw) as Record<string, string>;
  } catch {
    credentials = { apiKey: credentialsRaw };
  }
  const env = await getRuntimeEnv();
  const providerId = uid("prv");
  await run(
    db,
    "INSERT INTO providers (id, kind, label, config_enc, webhook_secret_enc, status, created_at) VALUES (?, ?, ?, ?, ?, 'active', ?)",
    providerId,
    kind,
    `${kind} — ${email}`,
    await encryptSecret(env.APP_SECRET ?? "", JSON.stringify(credentials)),
    credentials.webhookSecret ? await encryptSecret(env.APP_SECRET ?? "", credentials.webhookSecret) : "",
    nowIso(),
  );
  await run(
    db,
    `INSERT INTO mailboxes (id, kind, provider_id, label, email, credentials_enc, status, created_at)
     VALUES (?, 'provider', ?, ?, ?, '', 'active', ?)`,
    uid("mbx"),
    providerId,
    String(formData.get("label") ?? email) || email,
    email,
    nowIso(),
  );
  void name;
  await audit(db, user.id, "mailbox.create", "provider", providerId, kind);
  revalidatePath("/app/mailboxes");
}

/** Create a custom SMTP mailbox (IMAP polling settings ride along in credentials). */
export async function createSmtpMailboxAction(formData: FormData) {
  const { db, user } = await requireUser();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return;
  const credentials = {
    host: String(formData.get("host") ?? ""),
    port: Number(formData.get("port") ?? 587),
    username: String(formData.get("username") ?? email),
    password: String(formData.get("password") ?? ""),
    imapHost: String(formData.get("imapHost") ?? ""),
    imapPort: Number(formData.get("imapPort") ?? 993),
  };
  const env = await getRuntimeEnv();
  await run(
    db,
    `INSERT INTO mailboxes (id, kind, label, email, credentials_enc, status, created_at)
     VALUES (?, 'smtp', ?, ?, ?, 'active', ?)`,
    uid("mbx"),
    String(formData.get("label") ?? email) || email,
    email,
    await encryptSecret(env.APP_SECRET ?? "", JSON.stringify({ ...credentials, fromName: String(formData.get("name") ?? "") })),
    nowIso(),
  );
  await audit(db, user.id, "mailbox.create", "mailbox", undefined, "smtp");
  revalidatePath("/app/mailboxes");
}

export async function updateMailboxAction(mailboxId: string, formData: FormData) {
  const { db } = await requireUser();
  const dailyCap = Math.max(1, Math.min(500, Number(formData.get("dailyCap") ?? 40)));
  const hourlyCap = Math.max(1, Math.min(100, Number(formData.get("hourlyCap") ?? 10)));
  await run(
    db,
    `UPDATE mailboxes SET daily_cap = ?, hourly_cap = ?, window_start = ?, window_end = ?, timezone = ?,
     ramp_up = ?, signature = ? WHERE id = ?`,
    dailyCap,
    hourlyCap,
    String(formData.get("windowStart") ?? "08:00"),
    String(formData.get("windowEnd") ?? "18:00"),
    String(formData.get("timezone") ?? "UTC"),
    formData.get("rampEnabled") ? 1 : 0,
    String(formData.get("signature") ?? ""),
    mailboxId,
  );
  revalidatePath("/app/mailboxes");
}

export async function setMailboxStatusAction(mailboxId: string, status: string) {
  const { db } = await requireUser();
  await run(db, "UPDATE mailboxes SET status = ? WHERE id = ?", status, mailboxId);
  revalidatePath("/app/mailboxes");
}

export async function deleteMailboxAction(mailboxId: string) {
  const { db, user } = await requireUser();
  const mailbox = await q1<MailboxRow>(db, "SELECT * FROM mailboxes WHERE id = ?", mailboxId);
  if (mailbox?.provider_id) await run(db, "DELETE FROM providers WHERE id = ?", mailbox.provider_id);
  await run(db, "DELETE FROM mailboxes WHERE id = ?", mailboxId);
  await audit(db, user.id, "mailbox.delete", "mailbox", mailboxId);
  revalidatePath("/app/mailboxes");
}

export async function testMailboxAction(mailboxId: string): Promise<{ ok: boolean; detail: string }> {
  const { db } = await requireUser();
  const mailbox = await q1<MailboxRow>(db, "SELECT * FROM mailboxes WHERE id = ?", mailboxId);
  if (!mailbox) return { ok: false, detail: "Mailbox not found" };
  const env = await getRuntimeEnv();
  return testMailbox(db, mailbox, env);
}
