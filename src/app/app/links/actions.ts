"use server";
import { revalidatePath } from "next/cache";
import { nowIso, q1, run, uid } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { checkLink } from "@/lib/links";

export async function addLinkAction(formData: FormData) {
  const { db } = await requireUser();
  const targetPage = String(formData.get("targetPage") ?? "").trim();
  const assetId = String(formData.get("assetId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const leadId = String(formData.get("leadId") ?? "");
  if (!targetPage) return;
  const asset = assetId ? await q1<{ url: string }>(db, "SELECT url FROM project_assets WHERE id = ?", assetId) : null;
  await run(
    db,
    `INSERT INTO links (id, project_id, asset_id, campaign_lead_id, target_page, target_url, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    uid("lnk"),
    projectId || null,
    assetId || null,
    leadId || null,
    targetPage,
    asset?.url ?? "",
    nowIso(),
    nowIso(),
  );
  revalidatePath("/app/links");
}

export async function checkLinkAction(linkId: string) {
  const { db } = await requireUser();
  const link = await q1(db, "SELECT * FROM links WHERE id = ?", linkId);
  if (link) await checkLink(db, link as never);
  revalidatePath("/app/links");
}

export async function setLinkStatusAction(linkId: string, status: string) {
  const { db } = await requireUser();
  await run(db, "UPDATE links SET status = ?, updated_at = ? WHERE id = ?", status, nowIso(), linkId);
  revalidatePath("/app/links");
}

export async function reOutreachAction(linkId: string) {
  const { db, user } = await requireUser();
  const link = await q1<{ target_page: string }>(db, "SELECT * FROM links WHERE id = ?", linkId);
  await run(
    db,
    "INSERT INTO tasks (id, user_id, label, link_id, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)",
    uid("tsk"),
    user.id,
    `Re-outreach: link lost on ${link?.target_page ?? linkId} — pitch again or ask for it back`,
    linkId,
    nowIso(),
  );
  revalidatePath("/app/links");
}
