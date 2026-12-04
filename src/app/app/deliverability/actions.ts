"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { nowIso, run, uid } from "@/lib/db";
import { autoPauseRiskySenders } from "@/lib/health";
import { runWarmupTick } from "@/lib/warmup";
export async function toggleWarmupAction(mailboxId: string, enabled: boolean) { const { db } = await requireUser(); await run(db, "UPDATE mailboxes SET warmup_enabled=?, warmup_started_at=COALESCE(warmup_started_at,?) WHERE id=?", enabled ? 1 : 0, nowIso(), mailboxId); revalidatePath("/app/deliverability"); }
export async function warmupTickAction() { const { db } = await requireUser(); await runWarmupTick(db); revalidatePath("/app/deliverability"); }
export async function autoPauseAction() { const { db } = await requireUser(); await autoPauseRiskySenders(db); revalidatePath("/app/deliverability"); }
export async function addTrackingDomainAction(formData: FormData) { const { db } = await requireUser(); const domain = String(formData.get("domain") ?? "").trim().toLowerCase(); if (domain) await run(db, "INSERT OR IGNORE INTO tracking_domains (id,domain,status,dns_note,created_at) VALUES (?,?, 'pending', ?, ?)", uid("trd"), domain, "Add a CNAME for this host pointing at your instance, then check DNS. Tracking only works once the CNAME resolves to this instance.", nowIso()); revalidatePath("/app/deliverability"); }
