"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { nowIso, run, uid, audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { TEMPLATE_PACK } from "@/lib/template-packs";

export async function createTemplateAction(formData: FormData) {
  const { db, user } = await requireUser();
  await run(
    db,
    "INSERT INTO templates (id, name, campaign_type, subject, body, is_builtin, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
    uid("tpl"),
    String(formData.get("name") ?? "").trim(),
    String(formData.get("campaignType") ?? "custom"),
    String(formData.get("subject") ?? ""),
    String(formData.get("body") ?? ""),
    nowIso(),
  );
  await audit(db, user.id, "template.create", "template");
  revalidatePath("/app/templates");
}

export async function deleteTemplateAction(id: string) {
  const { db, user } = await requireUser();
  await run(db, "DELETE FROM templates WHERE id = ? AND is_builtin = 0", id);
  await audit(db, user.id, "template.delete", "template", id);
  revalidatePath("/app/templates");
}

export async function seedPackAction() {
  const { db } = await requireUser();
  for (const t of TEMPLATE_PACK) {
    await run(
      db,
      "INSERT OR IGNORE INTO templates (id, name, campaign_type, subject, body, personalise_note, is_builtin, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)",
      `tpl_pack_${t.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      t.name,
      t.campaignType,
      t.subject,
      t.body,
      t.personaliseNote,
      nowIso(),
    );
  }
  revalidatePath("/app/templates");
  redirect("/app/templates");
}
