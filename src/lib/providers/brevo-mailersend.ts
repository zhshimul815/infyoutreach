import type { AdapterContext, InboundEvent, OutboundMessage, SenderAdapter } from "./types";
import { escapeHtmlToBody } from "./types";

/** Brevo adapter — transactional API, credentials: { apiKey }. */
export const brevoAdapter: SenderAdapter = {
  kind: "brevo",
  label: "Brevo",
  family: "api",
  capabilities: { webhooks: true, replyPolling: false, api: true, smtp: true, termsWarning: true },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const f = ctx.fetchFn ?? fetch;
    const res = await f("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": ctx.credentials.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: msg.from, name: msg.fromName },
        to: [{ email: msg.to }],
        replyTo: msg.replyTo ? { email: msg.replyTo } : undefined,
        subject: msg.subject,
        textContent: msg.text,
        htmlContent: msg.html ?? escapeHtmlToBody(msg.text),
        headers: msg.headers,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!res.ok) throw new Error(`Brevo send failed (${res.status}): ${data.message ?? "unknown error"}`);
    return { providerMessageId: data.messageId ?? "" };
  },
  async testConnection(ctx: AdapterContext) {
    const f = ctx.fetchFn ?? fetch;
    const res = await f("https://api.brevo.com/v3/account", { headers: { "api-key": ctx.credentials.apiKey } });
    return res.ok
      ? { ok: true, detail: "Brevo API key accepted." }
      : { ok: false, detail: `Brevo rejected the key (${res.status}).` };
  },
};

export function parseBrevoWebhook(payload: Record<string, unknown>): InboundEvent[] {
  const event = String(payload.event ?? "");
  const email = String(payload.email ?? "");
  const providerMessageId = String(payload["message-id"] ?? payload.messageId ?? "");
  const reason = String(payload.reason ?? "");
  switch (event) {
    case "delivered":
      return [{ kind: "delivered", email, providerMessageId }];
    case "hard_bounce":
      return [{ kind: "bounce-hard", email, providerMessageId, reason: reason || "Brevo hard bounce" }];
    case "soft_bounce":
      return [{ kind: "bounce-soft", email, providerMessageId, reason: reason || "Brevo soft bounce" }];
    case "spam":
      return [{ kind: "complaint", email, providerMessageId }];
    case "opened":
    case "unique_opened":
      return [{ kind: "open", email, providerMessageId }];
    case "unsubscribed":
      return [{ kind: "unsubscribe", email, providerMessageId }];
    default:
      return [];
  }
}

/** MailerSend adapter — REST API, credentials: { apiKey }. */
export const mailersendAdapter: SenderAdapter = {
  kind: "mailersend",
  label: "MailerSend",
  family: "api",
  capabilities: { webhooks: true, replyPolling: false, api: true, smtp: true, termsWarning: true },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const f = ctx.fetchFn ?? fetch;
    const res = await f("https://api.mailersend.com/v1/email", {
      method: "POST",
      headers: { authorization: `Bearer ${ctx.credentials.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: { email: msg.from, name: msg.fromName },
        to: [{ email: msg.to }],
        reply_to: msg.replyTo ? { email: msg.replyTo } : undefined,
        subject: msg.subject,
        text: msg.text,
        html: msg.html ?? escapeHtmlToBody(msg.text),
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(`MailerSend send failed (${res.status}): ${data.message ?? "unknown error"}`);
    }
    return { providerMessageId: res.headers.get("x-message-id") ?? "" };
  },
  async testConnection(ctx: AdapterContext) {
    const f = ctx.fetchFn ?? fetch;
    const res = await f("https://api.mailersend.com/v1/domains", {
      headers: { authorization: `Bearer ${ctx.credentials.apiKey}` },
    });
    return res.ok
      ? { ok: true, detail: "MailerSend API key accepted." }
      : { ok: false, detail: `MailerSend rejected the key (${res.status}).` };
  },
};

export function parseMailersendWebhook(payload: Record<string, unknown>): InboundEvent[] {
  const type = String(payload.type ?? "");
  const data = (payload.data ?? {}) as Record<string, unknown>;
  const emailObj = (data.email ?? {}) as Record<string, unknown>;
  const recipient = (data.recipient ?? {}) as Record<string, unknown>;
  const email = String(recipient.email ?? emailObj.recipient ?? "");
  const providerMessageId = String(emailObj.id ?? data.message_id ?? "");
  switch (type) {
    case "activity.delivered":
      return [{ kind: "delivered", email, providerMessageId }];
    case "activity.hard_bounced":
      return [{ kind: "bounce-hard", email, providerMessageId, reason: "MailerSend hard bounce" }];
    case "activity.soft_bounced":
      return [{ kind: "bounce-soft", email, providerMessageId, reason: "MailerSend soft bounce" }];
    case "activity.spam_complaint":
      return [{ kind: "complaint", email, providerMessageId }];
    case "activity.opened":
      return [{ kind: "open", email, providerMessageId }];
    case "activity.unsubscribed":
      return [{ kind: "unsubscribe", email, providerMessageId }];
    default:
      return [];
  }
}
