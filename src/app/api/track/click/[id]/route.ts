import { NextResponse } from "next/server";
import { getDb, nowIso, run, uid } from "@/lib/db";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const target = new URL(request.url).searchParams.get("u") ?? "";
  if (!target.startsWith("http")) return NextResponse.json({ error: "Missing target" }, { status: 400 });
  const db = await getDb();
  const { q1 } = await import("@/lib/db");
  const message = await q1<{ campaign_id: string | null; contact_id: string | null; campaign_lead_id: string | null }>(
    db,
    "SELECT * FROM messages WHERE id = ?",
    id,
  );
  if (message) {
    await run(
      db,
      "INSERT INTO message_events (id, message_id, campaign_id, contact_id, campaign_lead_id, kind, detail, created_at) VALUES (?, ?, ?, ?, ?, 'clicked', ?, ?)",
      uid("evt"),
      id,
      message.campaign_id,
      message.contact_id,
      message.campaign_lead_id,
      target,
      nowIso(),
    );
  }
  return NextResponse.redirect(target);
}
