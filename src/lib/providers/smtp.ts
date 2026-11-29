import type { AdapterContext, OutboundMessage, SenderAdapter } from "./types";
import { mimeMessage } from "./types";
import { smtpSend, smtpTest, type SmtpConfig } from "./smtp-client";

/**
 * Custom SMTP mailbox adapter.
 * Mailbox credentials: { host, port, secure ("true"/"false"), username,
 * password, imapHost, imapPort }.
 */
export function smtpConfigFrom(creds: Record<string, string>): SmtpConfig {
  return {
    host: creds.host,
    port: Number(creds.port || 587),
    secure: creds.secure === "true" || Number(creds.port || 587) === 465,
    username: creds.username,
    password: creds.password,
  };
}

export const smtpAdapter: SenderAdapter = {
  kind: "smtp",
  label: "Custom SMTP / IMAP",
  family: "mailbox",
  capabilities: { webhooks: false, replyPolling: true, api: false, smtp: true, termsWarning: false },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const config = smtpConfigFrom(ctx.credentials);
    await smtpSend(config, mimeMessage(msg), msg.from, msg.to);
    // SMTP gives no message id; synthesise a stable local reference.
    return { providerMessageId: `smtp-${Date.now().toString(36)}` };
  },
  async testConnection(ctx: AdapterContext) {
    return smtpTest(smtpConfigFrom(ctx.credentials));
  },
};
