"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb, nowIso, run, uid, audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export async function createProjectAction(formData: FormData) {
  const { db, user } = await requireUser();
  const id = uid("prj");
  await run(
    db,
    "INSERT INTO projects (id, name, website, description, brand_name, brand_logo_url, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id,
    String(formData.get("name") ?? "").trim(),
    String(formData.get("website") ?? "").trim(),
    String(formData.get("description") ?? "").trim(),
    String(formData.get("brand_name") ?? "").trim(),
    String(formData.get("brand_logo_url") ?? "").trim(),
    user.id,
    nowIso(),
    nowIso(),
  );
  await audit(db, user.id, "project.create", "project", id);
  revalidatePath("/app/projects");
  redirect(`/app/projects/${id}`);
}

export async function updateProjectAction(projectId: string, formData: FormData) {
  const { db, user } = await requireUser();
  await run(
    db,
    "UPDATE projects SET name = ?, website = ?, description = ?, brand_name = ?, brand_logo_url = ?, updated_at = ? WHERE id = ?",
    String(formData.get("name") ?? "").trim(),
    String(formData.get("website") ?? "").trim(),
    String(formData.get("description") ?? "").trim(),
    String(formData.get("brand_name") ?? "").trim(),
    String(formData.get("brand_logo_url") ?? "").trim(),
    nowIso(),
    projectId,
  );
  await audit(db, user.id, "project.update", "project", projectId);
  revalidatePath(`/app/projects/${projectId}`);
}

export async function deleteProjectAction(projectId: string) {
  const { db, user } = await requireUser();
  await run(db, "DELETE FROM projects WHERE id = ?", projectId);
  await audit(db, user.id, "project.delete", "project", projectId);
  revalidatePath("/app/projects");
  redirect("/app/projects");
}

export async function addAssetAction(projectId: string, formData: FormData) {
  const { db } = await requireUser();
  const anchors = String(formData.get("preferred_anchors") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  await run(
    db,
    "INSERT INTO project_assets (id, project_id, url, title, description, preferred_anchors, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid("ast"),
    projectId,
    String(formData.get("url") ?? "").trim(),
    String(formData.get("title") ?? "").trim(),
    String(formData.get("description") ?? "").trim(),
    JSON.stringify(anchors),
    nowIso(),
  );
  revalidatePath(`/app/projects/${projectId}`);
}

export async function deleteAssetAction(projectId: string, assetId: string) {
  const { db } = await requireUser();
  void db;
  const database = await getDb();
  await run(database, "DELETE FROM project_assets WHERE id = ?", assetId);
  revalidatePath(`/app/projects/${projectId}`);
}
