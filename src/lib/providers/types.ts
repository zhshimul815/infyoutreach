/**
 * The single sender-adapter interface (plan §3.2). Every provider — mailbox
 * family and API family — implements send + testConnection + capabilities.
 */

export interface OutboundMessage {
  from: string;
  fromName?: string;
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  /** Threading: provider thread id (Gmail threadId / Graph conversationId). */
  threadKey?: string;
  inReplyToMessageId?: string;
}

export interface SendResult {
  providerMessageId: string;
  threadKey?: string;
}

export interface ProviderCapabilities {
  webhooks: boolean;
  replyPolling: boolean;
  api: boolean;
  smtp: boolean;
  /** True for the API family whose terms prohibit unsolicited outreach. */
  termsWarning: boolean;
}

export interface AdapterContext {
  /** Decrypted credentials/config object for this mailbox or provider. */
  credentials: Record<string, string>;
  /** Worker's send_email binding, when running on Cloudflare. */
  sendEmailBinding?: unknown;
  fetchFn?: typeof fetch;
}

export interface SenderAdapter {
  kind: string;
  label: string;
  family: "mailbox" | "api";
  capabilities: ProviderCapabilities;
  send(ctx: AdapterContext, msg: OutboundMessage): Promise<SendResult>;
  testConnection(ctx: AdapterContext): Promise<{ ok: boolean; detail: string }>;
}

/** Normalised inbound event, from polling or webhooks (plan §3.2). */
export interface InboundEvent {
  kind: "reply" | "bounce-hard" | "bounce-soft" | "delivered" | "complaint" | "open" | "unsubscribe";
  email: string;
  providerMessageId?: string;
  subject?: string;
  bodyText?: string;
  reason?: string;
  messageId?: string;
  threadKey?: string;
  receivedAt?: string;
}

export function mimeMessage(msg: OutboundMessage): string {
  const boundary = `infy_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const headers: Array<[string, string]> = [
    ["From", msg.fromName ? `${msg.fromName} <${msg.from}>` : msg.from],
    ["To", msg.to],
    ["Subject", msg.subject],
    ["MIME-Version", "1.0"],
    ["Content-Type", `multipart/alternative; boundary="${boundary}"`],
  ];
  if (msg.replyTo) headers.push(["Reply-To", msg.replyTo]);
  if (msg.inReplyToMessageId) {
    headers.push(["In-Reply-To", msg.inReplyToMessageId]);
    headers.push(["References", msg.inReplyToMessageId]);
  }
  for (const [k, v] of Object.entries(msg.headers ?? {})) headers.push([k, v]);
  const html = msg.html ?? escapeHtmlToBody(msg.text);
  return [
    headers.map(([k, v]) => `${k}: ${v}`).join("\r\n"),
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    msg.text,
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "",
    html,
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

export function escapeHtmlToBody(text: string): string {
  const esc = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.55">${esc
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
    .join("")}</div>`;
}

export function base64EncodeString(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

export function base64UrlEncodeString(s: string): string {
  return base64EncodeString(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
