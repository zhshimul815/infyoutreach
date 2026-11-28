import { getDb, nowIso, q1, run, uid } from "@/lib/db";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

const BOT_UA = /bot|crawler|spider|preview|headless|scanner|proofpoint|barracuda|mimecast/i;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ua = request.headers.get("user-agent") ?? "";
  // Apple Mail Privacy Protection and security scanners prefetch pixels —
  // those are not human opens and must not count (plan §9.3).
  if (!BOT_UA.test(ua)) {
    const db = await getDb();
    const message = await q1<{ id: string; campaign_id: string | null; contact_id: string | null; campaign_lead_id: string | null }>(
      db,
      "SELECT * FROM messages WHERE id = ?",
      id,
    );
    if (message) {
      const already = await q1(db, "SELECT id FROM message_events WHERE message_id = ? AND kind = 'opened' LIMIT 1", id);
      if (!already) {
        await run(
          db,
          "INSERT INTO message_events (id, message_id, campaign_id, contact_id, campaign_lead_id, kind, created_at) VALUES (?, ?, ?, ?, ?, 'opened', ?)",
          uid("evt"),
          id,
          message.campaign_id,
          message.contact_id,
          message.campaign_lead_id,
          nowIso(),
        );
      }
    }
  }
  return new Response(PIXEL, {
    headers: { "content-type": "image/gif", "cache-control": "no-store, max-age=0" },
  });
}
