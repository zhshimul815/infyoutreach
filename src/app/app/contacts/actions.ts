"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb, nowIso, q1, run, uid, audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { dedupeByDomain, dedupeByEmail, normaliseEmail, verifyEmail } from "@/lib/verification";
import { isSuppressed, suppressEmail } from "@/lib/engine";

export async function createContactAction(formData: FormData) {
  const { db, user } = await requireUser();
  const email = normaliseEmail(String(formData.get("email") ?? ""));
  const existing = await q1(db, "SELECT id FROM contacts WHERE email = ?", email);
  if (existing) redirect("/app/contacts?error=exists");
  const name = String(formData.get("name") ?? "").trim();
  const id = uid("ctc");
  const verification = await verifyEmail(email, { checkMx: false });
  await run(
    db,
    `INSERT INTO contacts (id, email, name, first_name, website, company, role_title, custom, verification_status, verification_reason, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?, ?)`,
    id,
    email,
    name,
    name.split(/\s+/)[0] ?? "",
    String(formData.get("website") ?? "").trim(),
    String(formData.get("company") ?? "").trim(),
    String(formData.get("role_title") ?? "").trim(),
    verification.status,
    verification.reason,
    nowIso(),
    nowIso(),
  );
  await audit(db, user.id, "contact.create", "contact", id);
  revalidatePath("/app/contacts");
  redirect(`/app/contacts/${id}`);
}

export async function updateContactAction(contactId: string, formData: FormData) {
  const { db } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  await run(
    db,
    "UPDATE contacts SET name = ?, first_name = ?, website = ?, company = ?, role_title = ?, updated_at = ? WHERE id = ?",
    name,
    name.split(/\s+/)[0] ?? "",
    String(formData.get("website") ?? "").trim(),
    String(formData.get("company") ?? "").trim(),
    String(formData.get("role_title") ?? "").trim(),
    nowIso(),
    contactId,
  );
  revalidatePath(`/app/contacts/${contactId}`);
}

export async function suppressContactAction(contactId: string, formData?: FormData) {
  void formData;
  const reason = "manual";
  const { db } = await requireUser();
  const contact = await q1<{ email: string }>(db, "SELECT email FROM contacts WHERE id = ?", contactId);
  if (contact) {
    await suppressEmail(db, contact.email, reason, "contacts page");
    await run(db, "UPDATE contacts SET status = 'suppressed', updated_at = ? WHERE id = ?", nowIso(), contactId);
  }
  revalidatePath("/app/contacts");
  revalidatePath(`/app/contacts/${contactId}`);
}

export async function unsuppressContactAction(contactId: string) {
  const { db } = await requireUser();
  const contact = await q1<{ email: string }>(db, "SELECT email FROM contacts WHERE id = ?", contactId);
  if (contact) {
    await run(db, "DELETE FROM suppressions WHERE email = ?", contact.email);
    await run(db, "UPDATE contacts SET status = 'active', updated_at = ? WHERE id = ?", nowIso(), contactId);
  }
  revalidatePath("/app/contacts");
  revalidatePath(`/app/contacts/${contactId}`);
}

export async function deleteContactAction(contactId: string) {
  const { db } = await requireUser();
  await run(db, "DELETE FROM contacts WHERE id = ?", contactId);
  revalidatePath("/app/contacts");
  redirect("/app/contacts");
}

export async function verifyContactAction(contactId: string) {
  const { db } = await requireUser();
  const contact = await q1<{ email: string }>(db, "SELECT email FROM contacts WHERE id = ?", contactId);
  if (!contact) return;
  const result = await verifyEmail(contact.email, { checkMx: true });
  await run(
    db,
    "UPDATE contacts SET verification_status = ?, verification_reason = ?, updated_at = ? WHERE id = ?",
    result.status,
    result.reason,
    nowIso(),
    contactId,
  );
  await run(
    db,
    "INSERT INTO verification_results (id, contact_id, email, status, checks, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid("ver"),
    contactId,
    contact.email,
    result.status,
    JSON.stringify(result.checks),
    result.reason,
    nowIso(),
  );
  revalidatePath(`/app/contacts/${contactId}`);
  revalidatePath("/app/contacts");
}

export interface ImportRow {
  email: string;
  name?: string;
  website?: string;
  company?: string;
  custom?: Record<string, string>;
}

export interface ImportSummary {
  jobId: string;
  total: number;
  imported: number;
  duplicates: number;
  invalid: number;
  suppressed: number;
}

export async function importContactsAction(input: {
  rows: ImportRow[];
  source: string;
  filename?: string;
  listId?: string;
  newListName?: string;
  dedupeDomains?: boolean;
  checkMx?: boolean;
}): Promise<ImportSummary> {
  const { db, user } = await requireUser();
  const database = await getDb();
  void db;
  let rows = input.rows.map((r) => ({ ...r, email: normaliseEmail(r.email) })).filter((r) => r.email);
  const total = rows.length;
  let duplicates = 0;
  const byEmail = dedupeByEmail(rows);
  duplicates += byEmail.duplicates.length;
  rows = byEmail.kept;
  if (input.dedupeDomains) {
    const byDomain = dedupeByDomain(rows);
    duplicates += byDomain.duplicates.length;
    rows = byDomain.kept;
  }

  let listId = input.listId ?? "";
  if (input.newListName) {
    listId = uid("lst");
    await run(database, "INSERT INTO lists (id, name, description, created_at) VALUES (?, ?, '', ?)", listId, input.newListName, nowIso());
  }

  let imported = 0;
  let invalid = 0;
  let suppressedCount = 0;
  const invalidRows: Array<{ email: string; reason: string }> = [];
  for (const row of rows.slice(0, 10000)) {
    const existing = await q1(database, "SELECT id FROM contacts WHERE email = ?", row.email);
    if (existing) {
      duplicates++;
      if (listId) {
        await run(database, "INSERT OR IGNORE INTO list_contacts (list_id, contact_id, added_at) VALUES (?, ?, ?)", listId, (existing as { id: string }).id, nowIso());
      }
      continue;
    }
    const verification = await verifyEmail(row.email, { checkMx: !!input.checkMx });
    if (verification.status === "invalid") {
      invalid++;
      invalidRows.push({ email: row.email, reason: verification.reason });
      continue;
    }
    const suppressed = await isSuppressed(database, row.email);
    if (suppressed) suppressedCount++;
    const id = uid("ctc");
    const name = row.name ?? "";
    await run(
      database,
      `INSERT INTO contacts (id, email, name, first_name, website, company, custom, status, verification_status, verification_reason, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      row.email,
      name,
      name.split(/\s+/)[0] ?? "",
      row.website ?? "",
      row.company ?? "",
      JSON.stringify(row.custom ?? {}),
      suppressed ? "suppressed" : "active",
      verification.status,
      verification.reason,
      nowIso(),
      nowIso(),
    );
    await run(
      database,
      "INSERT INTO verification_results (id, contact_id, email, status, checks, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      uid("ver"),
      id,
      row.email,
      verification.status,
      JSON.stringify(verification.checks),
      verification.reason,
      nowIso(),
    );
    if (listId) {
      await run(database, "INSERT OR IGNORE INTO list_contacts (list_id, contact_id, added_at) VALUES (?, ?, ?)", listId, id, nowIso());
    }
    imported++;
  }

  const jobId = uid("imp");
  await run(
    database,
    "INSERT INTO import_jobs (id, filename, source, total, imported, duplicates, invalid, report, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    jobId,
    input.filename ?? "",
    input.source,
    total,
    imported,
    duplicates,
    invalid,
    JSON.stringify({ invalidRows: invalidRows.slice(0, 200), suppressed: suppressedCount }),
    user.id,
    nowIso(),
  );
  revalidatePath("/app/contacts");
  return { jobId, total, imported, duplicates, invalid, suppressed: suppressedCount };
}

export async function undoImportAction(jobId: string) {
  const { db } = await requireUser();
  const job = await q1<{ created_at: string; undone: number }>(db, "SELECT * FROM import_jobs WHERE id = ?", jobId);
  if (!job || job.undone) return;
  // Contacts created by this import are those created in the job's minute window
  // with no campaign history — conservative undo: only contacts created_at >= job time
  // that are not in any campaign.
  await run(
    db,
    `DELETE FROM contacts WHERE created_at >= ? AND id NOT IN (SELECT contact_id FROM campaign_leads)`,
    job.created_at,
  );
  await run(db, "UPDATE import_jobs SET undone = 1 WHERE id = ?", jobId);
  revalidatePath("/app/contacts");
}
