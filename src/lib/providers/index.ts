import type { Db } from "../db";
import { q1 } from "../db";
import { decryptSecret, encryptSecret } from "../crypto";
import type { MailboxRow, ProviderRow } from "../rows";
import type { AdapterContext, InboundEvent, OutboundMessage, SenderAdapter } from "./types";
import { gmailAdapter, pollGmail } from "./gmail";
import { outlookAdapter, pollOutlook } from "./outlook";
import { smtpAdapter } from "./smtp";
import { resendAdapter } from "./resend";
import { sesAdapter } from "./ses";
import { brevoAdapter, mailersendAdapter } from "./brevo-mailersend";
import { cloudflareAdapter } from "./cloudflare-email";
import { pollImap } from "./imap";

export const MAILBOX_ADAPTERS: Record<string, SenderAdapter> = {
  gmail: gmailAdapter,
  outlook: outlookAdapter,
  smtp: smtpAdapter,
};

export const PROVIDER_ADAPTERS: Record<string, SenderAdapter> = {
  resend: resendAdapter,
  ses: sesAdapter,
  brevo: brevoAdapter,
  mailersend: mailersendAdapter,
  cloudflare: cloudflareAdapter,
};

/** Provider kinds whose terms prohibit unsolicited cold outreach (plan §5.2). */
export const TERMS_WARNING_KINDS = new Set(["resend", "ses", "brevo", "mailersend"]);

export interface RuntimeEnv {
  APP_SECRET?: string;
  SEND_EMAIL?: unknown;
}

export async function getRuntimeEnv(): Promise<RuntimeEnv> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const ctx = await getCloudflareContext({ async: true });
    const env = ctx?.env as unknown as RuntimeEnv | undefined;
    if (env?.APP_SECRET || env?.SEND_EMAIL) return env;
  } catch {
    /* local node runtime */
  }
  return {
    APP_SECRET: process.env.APP_SECRET || "local-dev-secret-change-me",
    SEND_EMAIL: undefined,
  };
}

export async function encryptCredentials(secret: string, obj: Record<string, string>): Promise<string> {
  return encryptSecret(secret, JSON.stringify(obj));
}

export async function decryptCredentials<T extends Record<string, string> = Record<string, string>>(
  secret: string,
  stored: string,
): Promise<T> {
  if (!stored) return {} as T;
  try {
    return JSON.parse(await decryptSecret(secret, stored)) as T;
  } catch {
    // Legacy/plaintext tolerance for locally seeded rows.
    try {
      return JSON.parse(stored) as T;
    } catch {
      return {} as T;
    }
  }
}

export interface ResolvedSender {
  adapter: SenderAdapter;
  ctx: AdapterContext;
  providerKind: string;
}

export async function resolveSender(db: Db, mailbox: MailboxRow, env: RuntimeEnv): Promise<ResolvedSender> {
  const secret = env.APP_SECRET ?? "";
  if (mailbox.kind === "provider") {
    if (!mailbox.provider_id) throw new Error("Mailbox has no provider configured");
    const provider = await q1<ProviderRow>(db, "SELECT * FROM providers WHERE id = ?", mailbox.provider_id);
    if (!provider) throw new Error("Provider not found for this mailbox");
    const adapter = PROVIDER_ADAPTERS[provider.kind];
    if (!adapter) throw new Error(`Unknown provider kind ${provider.kind}`);
    const credentials = await decryptCredentials(secret, provider.config_enc);
    return {
      adapter,
      ctx: { credentials, sendEmailBinding: env.SEND_EMAIL },
      providerKind: provider.kind,
    };
  }
  const adapter = MAILBOX_ADAPTERS[mailbox.kind];
  if (!adapter) throw new Error(`Unknown mailbox kind ${mailbox.kind}`);
  const credentials = await decryptCredentials(secret, mailbox.credentials_enc);
  return { adapter, ctx: { credentials, sendEmailBinding: env.SEND_EMAIL }, providerKind: mailbox.kind };
}

export async function sendViaMailbox(
  db: Db,
  mailbox: MailboxRow,
  env: RuntimeEnv,
  msg: OutboundMessage,
): Promise<{ providerMessageId: string; threadKey?: string; providerKind: string }> {
  const { adapter, ctx, providerKind } = await resolveSender(db, mailbox, env);
  const result = await adapter.send(ctx, msg);
  return { ...result, providerKind };
}

export async function testMailbox(
  db: Db,
  mailbox: MailboxRow,
  env: RuntimeEnv,
): Promise<{ ok: boolean; detail: string }> {
  try {
    const { adapter, ctx } = await resolveSender(db, mailbox, env);
    return await adapter.testConnection(ctx);
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "Connection test failed" };
  }
}

/** Poll a mailbox-family mailbox for replies/bounces. API providers: no-op. */
export async function pollMailbox(
  db: Db,
  mailbox: MailboxRow,
  env: RuntimeEnv,
): Promise<{ events: InboundEvent[]; cursor: string }> {
  const secret = env.APP_SECRET ?? "";
  const creds = await decryptCredentials(secret, mailbox.credentials_enc);
  const ctx: AdapterContext = { credentials: creds };
  if (mailbox.kind === "gmail") return pollGmail(ctx, mailbox.poll_cursor);
  if (mailbox.kind === "outlook") return pollOutlook(ctx, mailbox.poll_cursor);
  if (mailbox.kind === "smtp") {
    if (!creds.imapHost) return { events: [], cursor: mailbox.poll_cursor };
    return pollImap(
      {
        host: creds.imapHost,
        port: Number(creds.imapPort || 993),
        username: creds.username,
        password: creds.password,
      },
      mailbox.poll_cursor,
    );
  }
  return { events: [], cursor: mailbox.poll_cursor };
}
