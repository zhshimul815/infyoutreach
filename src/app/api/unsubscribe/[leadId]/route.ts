import { getDb, nowIso, q1, run, uid } from "@/lib/db";

/** Apply an unsubscribe: suppression + cancel every active lead for the contact. */
async function applyUnsubscribe(leadId: string): Promise<{ email: string } | null> {
  const db = await getDb();
  const lead = await q1<{ contact_id: string }>(db, "SELECT * FROM campaign_leads WHERE id = ?", leadId);
  if (!lead) return null;
  const contact = await q1<{ email: string }>(db, "SELECT email FROM contacts WHERE id = ?", lead.contact_id);
  if (!contact) return null;
  await run(
    db,
    "INSERT OR IGNORE INTO suppressions (id, email, reason, source, created_at) VALUES (?, ?, 'unsubscribe', 'unsubscribe-link', ?)",
    uid("sup"),
    contact.email.toLowerCase(),
    nowIso(),
  );
  await run(db, "UPDATE contacts SET status = 'unsubscribed', updated_at = ? WHERE id = ?", nowIso(), lead.contact_id);
  await run(
    db,
    "UPDATE campaign_leads SET status = 'unsubscribed', next_step_at = NULL, updated_at = ? WHERE contact_id = ? AND status IN ('pending-review','approved','queued','active','paused-ooo')",
    nowIso(),
    lead.contact_id,
  );
  await run(db, "DELETE FROM send_jobs WHERE campaign_lead_id IN (SELECT id FROM campaign_leads WHERE contact_id = ?)", lead.contact_id);
  return { email: contact.email };
}

const page = (title: string, body: string) =>
  new Response(
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#fafafa;color:#111}
main{max-width:420px;padding:24px;text-align:center}button{background:#111;color:#fff;border:0;padding:10px 18px;border-radius:8px;cursor:pointer}</style></head>
<body><main>${body}</main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );

/** RFC 8058 one-click unsubscribe (POST from the mail client). */
export async function POST(_request: Request, { params }: { params: Promise<{ leadId: string }> }) {
  const { leadId } = await params;
  const result = await applyUnsubscribe(leadId);
  return result
    ? new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } })
    : new Response(JSON.stringify({ ok: false }), { status: 404, headers: { "content-type": "application/json" } });
}

/** Human unsubscribe page: confirm button, then done. */
export async function GET(request: Request, { params }: { params: Promise<{ leadId: string }> }) {
  const { leadId } = await params;
  const url = new URL(request.url);
  if (url.searchParams.get("confirm") === "1") {
    const result = await applyUnsubscribe(leadId);
    if (!result) return page("Not found", "<h1>Link not recognised</h1><p>This unsubscribe link does not match any campaign.</p>");
    return page("Unsubscribed", `<h1>You are unsubscribed</h1><p>${result.email} will not receive further outreach from this sender.</p>`);
  }
  return page(
    "Unsubscribe",
    `<h1>Unsubscribe?</h1><p>You will stop receiving outreach emails from this sender.</p>
     <form method="get"><input type="hidden" name="confirm" value="1"><button type="submit">Yes, unsubscribe me</button></form>`,
  );
}
