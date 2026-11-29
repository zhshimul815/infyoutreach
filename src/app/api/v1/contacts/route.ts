import { NextResponse } from "next/server";
import { getDb, nowIso, q, q1, run, uid } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";
import { normaliseEmail, verifyEmail } from "@/lib/verification";
import { isSuppressed } from "@/lib/engine";

async function guard(request: Request) {
  const db = await getDb();
  const user = await authenticateApiKey(db, request.headers.get("authorization"));
  if (!user) return { error: NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 }) };
  return { db, user };
}

export async function GET(request: Request) {
  const { db, error } = await guard(request);
  if (error) return error;
  const url = new URL(request.url);
  const search = url.searchParams.get("q") ?? "";
  const rows = await q(
    db!,
    "SELECT id, email, name, website, company, status, verification_status, created_at FROM contacts WHERE email LIKE ? OR name LIKE ? ORDER BY created_at DESC LIMIT 200",
    `%${search}%`,
    `%${search}%`,
  );
  return NextResponse.json({ contacts: rows });
}

export async function POST(request: Request) {
  const { db, error } = await guard(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    name?: string;
    website?: string;
    company?: string;
    custom?: Record<string, unknown>;
    listName?: string;
  };
  const email = normaliseEmail(body.email ?? "");
  if (!email) return NextResponse.json({ error: "email is required" }, { status: 400 });
  const existing = await q1(db!, "SELECT id FROM contacts WHERE email = ?", email);
  if (existing) return NextResponse.json({ contact: existing, duplicate: true });
  if (await isSuppressed(db!, email)) return NextResponse.json({ error: "email is on the suppression list" }, { status: 409 });
  const verification = await verifyEmail(email, {});
  const id = uid("ctc");
  await run(
    db!,
    `INSERT INTO contacts (id, email, name, website, company, custom, status, verification_status, verification_reason, verified_at, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, 'api', ?, ?)`,
    id,
    email,
    body.name ?? "",
    body.website ?? "",
    body.company ?? "",
    JSON.stringify(body.custom ?? {}),
    verification.status,
    verification.reason,
    nowIso(),
    nowIso(),
    nowIso(),
  );
  if (body.listName) {
    let list = await q1<{ id: string }>(db!, "SELECT id FROM lists WHERE name = ?", body.listName);
    if (!list) {
      list = { id: uid("lst") };
      await run(db!, "INSERT INTO lists (id, name, source, created_at) VALUES (?, ?, 'api', ?)", list.id, body.listName, nowIso());
    }
    await run(db!, "INSERT OR IGNORE INTO list_contacts (list_id, contact_id, created_at) VALUES (?, ?, ?)", list.id, id, nowIso());
  }
  return NextResponse.json({ contact: { id, email }, duplicate: false }, { status: 201 });
}
