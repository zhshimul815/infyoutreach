/**
 * Outgoing webhooks (plan §12): HMAC-signed POSTs to owner-configured
 * endpoints. Signature header: X-InfyOutreach-Signature (hex HMAC-SHA256
 * of the raw body with the subscription secret).
 */
import type { Db } from "./db";
import { nowIso, q, run, uid } from "./db";
import { decryptSecret, hmacSha256Hex } from "./crypto";
import { getRuntimeEnv } from "./providers/index";

export type WebhookEventName =
  | "reply.received"
  | "email.bounced"
  | "link.won"
  | "link.lost"
  | "campaign.finished";

export async function dispatchWebhookEvent(
  db: Db,
  event: WebhookEventName,
  payload: Record<string, unknown>,
  fetchFn: typeof fetch = fetch,
): Promise<number> {
  const subs = await q<{ id: string; url: string; events: string; secret_enc: string }>(
    db,
    "SELECT * FROM webhook_subscriptions WHERE status = 'active'",
  );
  const env = await getRuntimeEnv();
  let delivered = 0;
  for (const sub of subs) {
    let events: string[] = [];
    try {
      events = JSON.parse(sub.events) as string[];
    } catch {
      events = [];
    }
    if (!events.includes(event) && !events.includes("*")) continue;
    const deliveryId = uid("whd");
    const body = JSON.stringify({ event, data: payload, sentAt: nowIso() });
    await run(
      db,
      "INSERT INTO webhook_deliveries (id, subscription_id, event, payload, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
      deliveryId,
      sub.id,
      event,
      body,
      nowIso(),
    );
    try {
      let signature = "";
      if (sub.secret_enc) {
        try {
          const secret = await decryptSecret(env.APP_SECRET ?? "", sub.secret_enc);
          signature = await hmacSha256Hex(secret, body);
        } catch {
          signature = "";
        }
      }
      const res = await fetchFn(sub.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(signature ? { "x-infyoutreach-signature": signature } : {}),
        },
        body,
      });
      await run(
        db,
        "UPDATE webhook_deliveries SET status = ?, attempts = 1, last_error = ? WHERE id = ?",
        res.ok ? "delivered" : "failed",
        res.ok ? "" : `HTTP ${res.status}`,
        deliveryId,
      );
      if (res.ok) delivered++;
    } catch (e) {
      await run(
        db,
        "UPDATE webhook_deliveries SET status = 'failed', attempts = 1, last_error = ? WHERE id = ?",
        e instanceof Error ? e.message : "delivery failed",
        deliveryId,
      );
    }
  }
  return delivered;
}
