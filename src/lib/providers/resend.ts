import type { AdapterContext, InboundEvent, OutboundMessage, SenderAdapter } from "./types";
import { escapeHtmlToBody } from "./types";
import { timingSafeEqual } from "../crypto";

/** Resend adapter — REST API (api.resend.com), credentials: { apiKey }. */
export const resendAdapter: SenderAdapter = {
  kind: "resend",
  label: "Resend",
  family: "api",
  capabilities: { webhooks: true, replyPolling: false, api: true, smtp: true, termsWarning: true },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const f = ctx.fetchFn ?? fetch;
    const res = await f("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${ctx.credentials.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: msg.fromName ? `${msg.fromName} <${msg.from}>` : msg.from,
        to: [msg.to],
        reply_to: msg.replyTo,
        subject: msg.subject,
        text: msg.text,
        html: msg.html ?? escapeHtmlToBody(msg.text),
        headers: msg.headers,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok || !data.id) throw new Error(`Resend send failed (${res.status}): ${data.message ?? "unknown error"}`);
    return { providerMessageId: data.id };
  },
  async testConnection(ctx: AdapterContext) {
    const f = ctx.fetchFn ?? fetch;
    const res = await f("https://api.resend.com/domains", {
      headers: { authorization: `Bearer ${ctx.credentials.apiKey}` },
    });
    return res.ok
      ? { ok: true, detail: "Resend API key accepted." }
      : { ok: false, detail: `Resend rejected the key (${res.status}).` };
  },
};

/** Parse a Resend (Svix) webhook payload into normalised events. */
export function parseResendWebhook(payload: Record<string, unknown>): InboundEvent[] {
  const type = String(payload.type ?? "");
  const data = (payload.data ?? {}) as Record<string, unknown>;
  const email = String((data.to as string[] | undefined)?.[0] ?? data.email ?? "");
  const providerMessageId = String(data.email_id ?? data.id ?? "");
  switch (type) {
    case "email.delivered":
      return [{ kind: "delivered", email, providerMessageId }];
    case "email.bounced":
      return [{ kind: "bounce-hard", email, providerMessageId, reason: String(data.bounce ?? "Resend reported a bounce") }];
    case "email.complained":
      return [{ kind: "complaint", email, providerMessageId }];
    case "email.opened":
      return [{ kind: "open", email, providerMessageId }];
    default:
      return [];
  }
}

/**
 * Verify a Svix signature (Resend webhooks): HMAC-SHA256 over
 * `${id}.${timestamp}.${body}` with the base64 `whsec_` secret.
 */
export async function verifySvixSignature(
  secret: string,
  msgId: string,
  timestamp: string,
  body: string,
  signatureHeader: string,
): Promise<boolean> {
  try {
    const rawSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
    const keyBytes = Uint8Array.from(atob(rawSecret), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", keyBytes as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${msgId}.${timestamp}.${body}`));
    const expected = btoa(String.fromCharCode(...new Uint8Array(sig)));
    return signatureHeader
      .split(" ")
      .map((part) => part.split(",")[1])
      .filter(Boolean)
      .some((candidate) => timingSafeEqual(candidate as string, expected));
  } catch {
    return false;
  }
}
