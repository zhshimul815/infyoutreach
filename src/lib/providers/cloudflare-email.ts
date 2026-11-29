import type { AdapterContext, OutboundMessage, SenderAdapter } from "./types";
import { mimeMessage } from "./types";

/**
 * Cloudflare Email Sending adapter — uses the Worker's `send_email` binding.
 * The binding is commented out in wrangler.toml by default (it requires
 * Workers Paid + Email Sending enabled); see docs/providers/cloudflare-email.md.
 * Credentials: {} — the sender identity comes from the mailbox address.
 */
export const cloudflareAdapter: SenderAdapter = {
  kind: "cloudflare",
  label: "Cloudflare Email Sending",
  family: "api",
  capabilities: { webhooks: false, replyPolling: false, api: true, smtp: false, termsWarning: false },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const binding = ctx.sendEmailBinding as
      | { send: (m: unknown) => Promise<{ messageId: string }> }
      | undefined;
    if (!binding) {
      throw new Error(
        "Cloudflare Email Sending binding is not configured. Uncomment [[send_email]] in wrangler.toml and redeploy (requires Workers Paid).",
      );
    }
    // `cloudflare:email` EmailMessage carries the raw MIME message.
    const { EmailMessage } = (await import(/* webpackIgnore: true */ "cloudflare:email")) as {
      EmailMessage: new (from: string, to: string, raw: string) => unknown;
    };
    const message = new EmailMessage(msg.from, msg.to, mimeMessage(msg));
    const result = await binding.send(message);
    return { providerMessageId: result.messageId ?? "" };
  },
  async testConnection(ctx: AdapterContext) {
    return ctx.sendEmailBinding
      ? { ok: true, detail: "send_email binding is present." }
      : { ok: false, detail: "send_email binding missing — uncomment [[send_email]] in wrangler.toml and redeploy." };
  },
};
