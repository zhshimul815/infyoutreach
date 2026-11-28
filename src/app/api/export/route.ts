import { NextResponse } from "next/server";
import { getDb, q } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

/** Full data export (plan §12): every user-owned table as one JSON download. */
export async function GET() {
  const db = await getDb();
  const user = await getCurrentUser(db);
  if (!user || user.role !== "owner") return NextResponse.json({ error: "Owner sign-in required" }, { status: 401 });
  const tables = [
    "projects", "project_assets", "contacts", "lists", "list_contacts", "tags", "contact_tags", "segments",
    "suppressions", "campaigns", "campaign_steps", "campaign_variants", "campaign_leads", "messages",
    "message_events", "threads", "links", "link_checks", "templates", "tasks", "notes", "reports",
    "verification_results", "import_jobs",
  ];
  const data: Record<string, unknown[]> = {};
  for (const table of tables) {
    data[table] = await q(db, `SELECT * FROM ${table}`);
  }
  // Mailboxes/providers are exported without credentials.
  data.mailboxes = await q(db, "SELECT id, kind, label, email, name, status, daily_cap, hourly_cap, created_at FROM mailboxes");
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), data }, null, 2);
  return new Response(body, {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="infyoutreach-export.json"`,
    },
  });
}
