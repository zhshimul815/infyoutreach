import { NextResponse } from "next/server";
import { getDb, q } from "@/lib/db";
import { ingestInboundEvent } from "@/lib/inbox";
import { decryptSecret } from "@/lib/crypto";
import { getRuntimeEnv } from "@/lib/providers/index";
import { parseResendWebhook, verifySvixSignature } from "@/lib/providers/resend";
import { parseBrevoWebhook, parseMailersendWebhook } from "@/lib/providers/brevo-mailersend";
import { parseSesSns, verifySnsSignature } from "@/lib/providers/ses";
import type { InboundEvent } from "@/lib/providers/types";

/**
 * One inbound webhook endpoint for every API provider. Signatures are
 * verified per provider before anything is trusted:
 *  - Resend: Svix signature (webhook secret stored on the provider row)
 *  - SES: SNS signature (cryptographic, verified against the signing cert)
 *  - Brevo / MailerSend: shared secret in the x-webhook-secret header (or
 *    ?secret=) when one is configured on the provider row.
 */
export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const raw = await request.text();
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const db = await getDb();
  const env = await getRuntimeEnv();

  async function providerSecrets(kind: string): Promise<Array<Record<string, string>>> {
    const rows = await q<{ config_enc: string }>(db, "SELECT config_enc FROM providers WHERE kind = ? LIMIT 5", kind);
    const out: Array<Record<string, string>> = [];
    for (const row of rows) {
      try {
        out.push(JSON.parse(await decryptSecret(env.APP_SECRET ?? "", row.config_enc)) as Record<string, string>);
      } catch {
        /* skip undecryptable rows */
      }
    }
    return out;
  }

  let events: InboundEvent[] = [];
  if (provider === "ses") {
    const valid = await verifySnsSignature(payload as never).catch(() => false);
    if (!valid) return NextResponse.json({ error: "Invalid SNS signature" }, { status: 401 });
    if (payload.Type === "SubscriptionConfirmation" && typeof payload.SubscribeURL === "string") {
      await fetch(payload.SubscribeURL).catch(() => undefined);
      return NextResponse.json({ ok: true, confirmed: true });
    }
    events = parseSesSns(payload);
  } else if (provider === "resend") {
    const secrets = await providerSecrets("resend");
    let verified = secrets.length === 0;
    for (const creds of secrets) {
      if (!creds.webhookSecret) {
        verified = true;
        break;
      }
      verified = await verifySvixSignature(
        creds.webhookSecret,
        request.headers.get("svix-id") ?? "",
        request.headers.get("svix-timestamp") ?? "",
        raw,
        request.headers.get("svix-signature") ?? "",
      );
      if (verified) break;
    }
    if (!verified) return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    events = parseResendWebhook(payload);
  } else if (provider === "brevo" || provider === "mailersend") {
    const secrets = await providerSecrets(provider);
    const provided = request.headers.get("x-webhook-secret") ?? new URL(request.url).searchParams.get("secret") ?? "";
    let verified = secrets.length === 0;
    for (const creds of secrets) {
      if (!creds.webhookSecret || creds.webhookSecret === provided) {
        verified = true;
        break;
      }
    }
    if (!verified) return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
    events = provider === "brevo" ? parseBrevoWebhook(payload) : parseMailersendWebhook(payload);
  } else {
    return NextResponse.json({ error: `Webhooks are not supported for ${provider}` }, { status: 400 });
  }

  let ingested = 0;
  for (const event of events) {
    await ingestInboundEvent(db, null, event);
    ingested++;
  }
  return NextResponse.json({ ok: true, ingested });
}
