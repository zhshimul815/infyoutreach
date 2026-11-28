import { NextResponse } from "next/server";
import { getDb, q } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";

export async function GET(request: Request) {
  const db = await getDb();
  const user = await authenticateApiKey(db, request.headers.get("authorization"));
  if (!user) return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  const campaigns = await q(
    db,
    `SELECT c.id, c.name, c.type, c.status, c.project_id,
       (SELECT COUNT(*) FROM campaign_leads cl WHERE cl.campaign_id = c.id) AS leads,
       (SELECT COUNT(*) FROM messages m WHERE m.campaign_id = c.id AND m.direction = 'outbound' AND m.status IN ('sent','delivered')) AS sent,
       (SELECT COUNT(*) FROM campaign_leads cl WHERE cl.campaign_id = c.id AND cl.status = 'replied') AS replied
     FROM campaigns c ORDER BY c.updated_at DESC LIMIT 100`,
  );
  return NextResponse.json({ campaigns });
}
