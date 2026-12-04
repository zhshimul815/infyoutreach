"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSetting, nowIso, q, run, setSetting, uid, audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { generateTotpSecret, hashPassword, randomToken, verifyPassword, verifyTotp } from "@/lib/crypto";
import { getDb } from "@/lib/db";


async function requireOwner() {
  const ctx = await requireUser();
  if (ctx.user.role !== "owner") throw new Error("Owner role required.");
  return ctx;
}

export async function saveInstanceSettingsAction(formData: FormData) {
  const { db, user } = await requireOwner();
  await setSetting(db, "compliance_footer", String(formData.get("complianceFooter") ?? ""));
  await setSetting(db, "default_daily_cap", String(formData.get("defaultDailyCap") ?? "40"));
  await setSetting(db, "discovery_user_agent", String(formData.get("discoveryUserAgent") ?? ""));
  await audit(db, user.id, "settings.update", "settings");
  revalidatePath("/app/settings");
}

export async function inviteMemberAction(formData: FormData) {
  const { db, user } = await requireOwner();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "member");
  if (!email) return;
  const token = randomToken(24);
  await run(
    db,
    "INSERT INTO team_invites (id, email, role, token, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid("inv"),
    email,
    role,
    token,
    user.id,
    new Date(Date.now() + 7 * 86400_000).toISOString(),
    nowIso(),
  );
  await audit(db, user.id, "team.invite", "user", undefined, email);
  revalidatePath("/app/settings");
}

export async function createApiKeyAction(formData: FormData) {
  const { db, user } = await requireOwner();
  const name = String(formData.get("name") ?? "API key").trim();
  const { createApiKey } = await import("@/lib/auth");
  const { key } = await createApiKey(db, name);
  await audit(db, user.id, "apikey.create", "api_key", undefined, name);
  // Shown once via a one-time setting slot the settings page reads and clears.
  await setSetting(db, `apikey_flash:${user.id}`, key);
  revalidatePath("/app/settings");
}

export async function revokeApiKeyAction(keyId: string) {
  const { db, user } = await requireOwner();
  await run(db, "UPDATE api_keys SET revoked = 1 WHERE id = ?", keyId);
  await audit(db, user.id, "apikey.revoke", "api_key", keyId);
  revalidatePath("/app/settings");
}

export async function createWebhookAction(formData: FormData) {
  const { db, user } = await requireOwner();
  const url = String(formData.get("url") ?? "").trim();
  const events = String(formData.get("events") ?? "reply.received").split(",").map((e) => e.trim()).filter(Boolean);
  if (!url) return;
  await run(
    db,
    "INSERT INTO webhook_subscriptions (id, url, events, secret, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    uid("whk"),
    url,
    JSON.stringify(events),
    randomToken(24),
    user.id,
    nowIso(),
  );
  await audit(db, user.id, "webhook.create", "webhook", undefined, url);
  revalidatePath("/app/settings");
}

export async function deleteWebhookAction(id: string) {
  const { db, user } = await requireOwner();
  await run(db, "DELETE FROM webhook_subscriptions WHERE id = ?", id);
  await audit(db, user.id, "webhook.delete", "webhook", id);
  revalidatePath("/app/settings");
}

export async function saveAiConfigAction(formData: FormData) {
  const { db, user } = await requireOwner();
  const provider = String(formData.get("provider") ?? "openai");
  const apiKey = String(formData.get("apiKey") ?? "").trim();
  const model = String(formData.get("model") ?? "").trim();
  const baseUrl = String(formData.get("baseUrl") ?? "").trim();
  const mode = String(formData.get("classificationMode") ?? "rules");
  await setSetting(db, "ai_classification_mode", mode === "ai" ? "ai" : "rules");
  const existing = await q(db, "SELECT id FROM ai_configs LIMIT 1");
  const { encryptSecret } = await import("@/lib/crypto");
  const { getRuntimeEnv } = await import("@/lib/providers/index");
  const env = await getRuntimeEnv();
  if (existing.length > 0) {
    const id = (existing[0] as { id: string }).id;
    if (apiKey) await run(db, "UPDATE ai_configs SET provider = ?, api_key_enc = ?, model = ?, base_url = ?, enabled = 1 WHERE id = ?", provider, await encryptSecret(env.APP_SECRET ?? "", apiKey), model, baseUrl, id);
    else await run(db, "UPDATE ai_configs SET provider = ?, model = ?, base_url = ?, enabled = 1 WHERE id = ?", provider, model, baseUrl, id);
  } else {
    // Custom/local endpoints may have no key; hosted providers save an empty
    // key only as a disabled-until-keyed record (getAiConfig returns null).
    await run(db, "INSERT INTO ai_configs (id, provider, api_key_enc, model, base_url, enabled, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)", uid("aic"), provider, apiKey ? await encryptSecret(env.APP_SECRET ?? "", apiKey) : "", model, baseUrl, nowIso());
  }
  await audit(db, user.id, "ai.config", "ai_config");
  revalidatePath("/app/settings");
}

export async function changePasswordAction(formData: FormData) {
  const { db, user } = await requireUser();
  const current = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const full = await q(db, "SELECT password_hash FROM users WHERE id = ?", user.id).then((r) => r[0] as { password_hash: string });
  if (!(await verifyPassword(current, full.password_hash))) throw new Error("Current password is wrong.");
  if (next.length < 10) throw new Error("New password must be at least 10 characters.");
  await run(db, "UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(next), user.id);
  await audit(db, user.id, "user.password.change", "user", user.id);
  revalidatePath("/app/settings");
}

export async function startTotpAction() {
  const { db, user } = await requireUser();
  const secret = generateTotpSecret();
  await setSetting(db, `totp_pending:${user.id}`, secret);
  revalidatePath("/app/settings");
}

export async function confirmTotpAction(formData: FormData) {
  const { db, user } = await requireUser();
  const secret = await getSetting(db, `totp_pending:${user.id}`);
  const code = String(formData.get("code") ?? "");
  if (!secret || !(await verifyTotp(secret, code))) throw new Error("That code did not match — try again.");
  await run(db, "UPDATE users SET totp_secret = ? WHERE id = ?", secret, user.id);
  await setSetting(db, `totp_pending:${user.id}`, "");
  await audit(db, user.id, "user.totp.enable", "user", user.id);
  revalidatePath("/app/settings");
}

export async function disableTotpAction() {
  const { db, user } = await requireUser();
  await run(db, "UPDATE users SET totp_secret = NULL WHERE id = ?", user.id);
  await audit(db, user.id, "user.totp.disable", "user", user.id);
  revalidatePath("/app/settings");
}

export async function markAllNotificationsReadAction() {
  const { db, user } = await requireUser();
  await run(db, "UPDATE notifications SET read = 1 WHERE user_id = ?", user.id);
  revalidatePath("/app/settings");
  revalidatePath("/app");
}

export async function wipeDataAction(formData: FormData) {
  const { db, user } = await requireOwner();
  if (String(formData.get("confirm") ?? "") !== "WIPE") throw new Error('Type WIPE to confirm.');
  const tables = [
    "send_jobs", "message_events", "messages", "threads", "campaign_leads", "campaign_variants", "campaign_steps",
    "campaigns", "link_checks", "links", "list_contacts", "contact_tags", "contacts", "lists", "segments",
    "project_assets", "projects", "suppressions", "tasks", "notes", "templates", "reports", "webhook_deliveries",
    "webhook_subscriptions", "verification_results", "import_jobs", "mailboxes", "providers", "notifications",
  ];
  for (const t of tables) await run(db, `DELETE FROM ${t}`);
  await audit(db, user.id, "data.wipe", "settings");
  revalidatePath("/app/settings");
  redirect("/app");
}

/** Read-and-clear the one-time API key flash for the settings page. */
export async function takeApiKeyFlash(userId: string): Promise<string> {
  const db = await getDb();
  const key = await getSetting(db, `apikey_flash:${userId}`);
  if (key) await setSetting(db, `apikey_flash:${userId}`, "");
  return key;
}
