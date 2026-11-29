"use server";
import { revalidatePath } from "next/cache";
import { nowIso, run, uid, audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { randomToken } from "@/lib/crypto";

export async function createShareLinkAction(projectId: string) {
  const { db, user } = await requireUser();
  const token = randomToken(24);
  await run(
    db,
    "INSERT INTO reports (id, project_id, token, created_by, created_at) VALUES (?, ?, ?, ?, ?)",
    uid("rpt"),
    projectId,
    token,
    user.id,
    nowIso(),
  );
  await audit(db, user.id, "report.share.create", "project", projectId);
  revalidatePath("/app/reports");
  return { token };
}

export async function revokeShareLinkAction(reportId: string) {
  const { db, user } = await requireUser();
  await run(db, "UPDATE reports SET revoked = 1 WHERE id = ?", reportId);
  await audit(db, user.id, "report.share.revoke", "report", reportId);
  revalidatePath("/app/reports");
}
