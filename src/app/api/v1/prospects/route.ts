import { NextResponse } from "next/server";
import { getDb, nowIso, q1, run, uid } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";
import { normaliseEmail, verifyEmail } from "@/lib/verification";
import { isSuppressed } from "@/lib/engine";

/**
 * Browser-extension endpoint (plan Phase 4): save the page the user is looking
 * at as a prospect. Body: { url, title, email?, emails?, projectId?, listName? }
 */
export async function POST(request: Request) {
  const db = await getDb();
  const user = await authenticateApiKey(db, request.headers.get("authorization"));
  if (!user) return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as {
    url?: string;
    title?: string;
    email?: string;
    emails?: string[];
    projectId?: string;
    listName?: string;
  };
  const pageUrl = (body.url ?? "").trim();
  if (!pageUrl) return NextResponse.json({ error: "url is required" }, { status: 400 });
  const candidates = [body.email, ...(body.emails ?? [])].filter(Boolean) as string[];
  const email = normaliseEmail(candidates[0] ?? "");
  const domain = (() => {
    try {
      return new URL(pageUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();

  let contactId: string | null = null;
  if (email) {
    const existing = await q1<{ id: string }>(db, "SELECT id FROM contacts WHERE email = ?", email);
    if (existing) contactId = existing.id;
    else if (!(await isSuppressed(db, email))) {
      const verification = await verifyEmail(email, {});
      contactId = uid("ctc");
      await run(
        db,
        `INSERT INTO contacts (id, email, name, website, custom, status, verification_status, verification_reason, verified_at, source, created_at, updated_at)
         VALUES (?, ?, '', ?, ?, 'active', ?, ?, ?, 'extension', ?, ?)`,
        contactId,
        email,
        domain ? `https://${domain}` : "",
        JSON.stringify({ sourcePage: pageUrl, pageTitle: body.title ?? "" }),
        verification.status,
        verification.reason,
        nowIso(),
        nowIso(),
        nowIso(),
      );
    }
  }

  // Record the page as a link opportunity when a project is chosen.
  if (body.projectId) {
    await run(
      db,
      `INSERT INTO links (id, project_id, target_page, target_url, status, created_at, updated_at)
       VALUES (?, ?, ?, '', 'prospecting', ?, ?)`,
      uid("lnk"),
      body.projectId,
      pageUrl,
      nowIso(),
      nowIso(),
    );
  }
  if (contactId && body.listName) {
    let list = await q1<{ id: string }>(db, "SELECT id FROM lists WHERE name = ?", body.listName);
    if (!list) {
      list = { id: uid("lst") };
      await run(db, "INSERT INTO lists (id, name, source, created_at) VALUES (?, ?, 'extension', ?)", list.id, body.listName, nowIso());
    }
    await run(db, "INSERT OR IGNORE INTO list_contacts (list_id, contact_id, created_at) VALUES (?, ?, ?)", list.id, contactId, nowIso());
  }
  return NextResponse.json({ ok: true, contactId, email: email || null, domain });
}
