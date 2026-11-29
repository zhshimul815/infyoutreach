import type { AdapterContext, InboundEvent, OutboundMessage, SenderAdapter } from "./types";
import { escapeHtmlToBody } from "./types";

/**
 * Amazon SES adapter — SESv2 SendEmail over HTTPS with AWS SigV4 signing.
 * Credentials: { accessKeyId, secretAccessKey, region }.
 */

async function hmac(key: Uint8Array | string, data: string): Promise<Uint8Array> {
  const raw = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const k = await crypto.subtle.importKey("raw", raw as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data)));
}

async function sha256HexStr(data: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SigV4Result {
  authorization: string;
  amzDate: string;
  payloadHash: string;
}

export async function signSigV4(input: {
  method: string;
  host: string;
  path: string;
  body: string;
  service: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now?: Date;
  extraHeaders?: Record<string, string>;
}): Promise<SigV4Result> {
  const now = input.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256HexStr(input.body);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    host: input.host,
    "x-amz-date": amzDate,
    ...(input.extraHeaders ?? {}),
  };
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((k) => `${k}:${headers[k].trim()}\n`)
    .join("");
  const canonicalRequest = [input.method, input.path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${input.region}/${input.service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256HexStr(canonicalRequest)].join("\n");
  const kDate = await hmac(`AWS4${input.secretAccessKey}`, dateStamp);
  const kRegion = await hmac(kDate, input.region);
  const kService = await hmac(kRegion, input.service);
  const kSigning = await hmac(kService, "aws4_request");
  const signature = hex(await hmac(kSigning, stringToSign));
  return {
    authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    amzDate,
    payloadHash,
  };
}

export const sesAdapter: SenderAdapter = {
  kind: "ses",
  label: "Amazon SES",
  family: "api",
  capabilities: { webhooks: true, replyPolling: false, api: true, smtp: true, termsWarning: true },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const region = ctx.credentials.region || "us-east-1";
    const host = `email.${region}.amazonaws.com`;
    const body = JSON.stringify({
      FromEmailAddress: msg.fromName ? `${msg.fromName} <${msg.from}>` : msg.from,
      Destination: { ToAddresses: [msg.to] },
      ReplyToAddresses: msg.replyTo ? [msg.replyTo] : undefined,
      Content: {
        Simple: {
          Subject: { Data: msg.subject, Charset: "UTF-8" },
          Body: {
            Text: { Data: msg.text, Charset: "UTF-8" },
            Html: { Data: msg.html ?? escapeHtmlToBody(msg.text), Charset: "UTF-8" },
          },
        },
      },
    });
    const signed = await signSigV4({
      method: "POST",
      host,
      path: "/v2/email/outbound-emails",
      body,
      service: "ses",
      region,
      accessKeyId: ctx.credentials.accessKeyId,
      secretAccessKey: ctx.credentials.secretAccessKey,
    });
    const f = ctx.fetchFn ?? fetch;
    const res = await f(`https://${host}/v2/email/outbound-emails`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-amz-date": signed.amzDate,
        authorization: signed.authorization,
      },
      body,
    });
    const data = (await res.json().catch(() => ({}))) as { MessageId?: string; message?: string };
    if (!res.ok) throw new Error(`SES send failed (${res.status}): ${data.message ?? "unknown error"}`);
    return { providerMessageId: data.MessageId ?? "" };
  },
  async testConnection(ctx: AdapterContext) {
    const region = ctx.credentials.region || "us-east-1";
    const host = `email.${region}.amazonaws.com`;
    const signed = await signSigV4({
      method: "GET",
      host,
      path: "/v2/email/account",
      body: "",
      service: "ses",
      region,
      accessKeyId: ctx.credentials.accessKeyId,
      secretAccessKey: ctx.credentials.secretAccessKey,
    });
    const f = ctx.fetchFn ?? fetch;
    const res = await f(`https://${host}/v2/email/account`, {
      headers: { "x-amz-date": signed.amzDate, authorization: signed.authorization },
    });
    return res.ok
      ? { ok: true, detail: "SES credentials accepted." }
      : { ok: false, detail: `SES rejected the credentials (${res.status}). Check region and IAM permissions.` };
  },
};

/** SES notifications arrive as SNS messages; the SES JSON is in `Message`. */
export function parseSesSns(payload: Record<string, unknown>): InboundEvent[] {
  let inner: Record<string, unknown> = payload;
  if (typeof payload.Message === "string") {
    try {
      inner = JSON.parse(payload.Message) as Record<string, unknown>;
    } catch {
      return [];
    }
  }
  const eventType = String(inner.eventType ?? inner.notificationType ?? "");
  const mail = (inner.mail ?? {}) as Record<string, unknown>;
  const destination = (mail.destination as string[] | undefined) ?? [];
  const email = destination[0] ?? "";
  const providerMessageId = String(mail.messageId ?? "");
  switch (eventType) {
    case "Delivery":
      return [{ kind: "delivered", email, providerMessageId }];
    case "Bounce": {
      const bounce = (inner.bounce ?? {}) as Record<string, unknown>;
      const hard = String(bounce.bounceType ?? "") === "Permanent";
      return [{ kind: hard ? "bounce-hard" : "bounce-soft", email, providerMessageId, reason: `SES bounce (${String(bounce.bounceType ?? "unknown")})` }];
    }
    case "Complaint":
      return [{ kind: "complaint", email, providerMessageId }];
    case "Open":
      return [{ kind: "open", email, providerMessageId }];
    default:
      return [];
  }
}

/**
 * Verify an SNS signature (RSA-SHA1 / SHA256 with the signing cert).
 * `fetchCert` is injectable for tests. Only certs hosted on sns.*.amazonaws.com
 * are accepted.
 */
export async function verifySnsSignature(
  payload: Record<string, unknown>,
  fetchCert: (url: string) => Promise<string> = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("cert fetch failed");
    return res.text();
  },
): Promise<boolean> {
  try {
    const certUrl = String(payload.SigningCertURL ?? payload.SigningCertUrl ?? "");
    if (!/^https:\/\/sns\.[a-z0-9-]+\.amazonaws\.com\//.test(certUrl)) return false;
    const fields =
      payload.Type === "Notification"
        ? ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"]
        : ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"];
    let canonical = "";
    for (const field of fields) {
      if (payload[field] !== undefined) canonical += `${field}\n${String(payload[field])}\n`;
    }
    const pem = await fetchCert(certUrl);
    const der = pem.replace(/-----BEGIN CERTIFICATE-----/, "").replace(/-----END CERTIFICATE-----/, "").replace(/\s/g, "");
    const certBytes = Uint8Array.from(atob(der), (c) => c.charCodeAt(0));
    const cert = await crypto.subtle.importKey("spki", extractSpkiFromX509(certBytes) as BufferSource, { name: "RSASSA-PKCS1-v1_5", hash: payload.SignatureVersion === "2" ? "SHA-256" : "SHA-1" }, false, ["verify"]).catch(() => null);
    if (!cert) return false;
    const sigBytes = Uint8Array.from(atob(String(payload.Signature ?? "")), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cert, sigBytes as BufferSource, new TextEncoder().encode(canonical) as BufferSource);
  } catch {
    return false;
  }
}

/** Extract the SubjectPublicKeyInfo from a DER X.509 certificate (ASN.1 walk). */
export function extractSpkiFromX509(der: Uint8Array): Uint8Array {
  interface El {
    tag: number;
    start: number; // offset of tag byte
    contentStart: number;
    total: number; // header + content length
  }
  function parseElement(at: number): El {
    const tag = der[at];
    let q = at + 1;
    const first = der[q++];
    let len: number;
    if (first < 0x80) len = first;
    else {
      const n = first & 0x7f;
      len = 0;
      for (let i = 0; i < n; i++) len = (len << 8) | der[q++];
    }
    return { tag, start: at, contentStart: q, total: q - at + len };
  }
  const cert = parseElement(0);
  if (cert.tag !== 0x30) throw new Error("Not a certificate SEQUENCE");
  const tbs = parseElement(cert.contentStart);
  if (tbs.tag !== 0x30) throw new Error("Not a TBSCertificate SEQUENCE");
  let cursor = tbs.contentStart;
  const first = parseElement(cursor);
  if (first.tag === 0xa0) cursor += first.total; // optional [0] version
  // Skip serial, signature, issuer, validity, subject — SPKI is next.
  for (let i = 0; i < 5; i++) {
    const el = parseElement(cursor);
    cursor += el.total;
  }
  const spki = parseElement(cursor);
  if (spki.tag !== 0x30) throw new Error("SPKI not found in certificate");
  return der.slice(spki.start, spki.start + spki.total);
}
