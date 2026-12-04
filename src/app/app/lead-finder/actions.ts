"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { nowIso, run, setSetting, uid } from "@/lib/db";
import { searchOwnContacts, discoverLeads, enrichEmail } from "@/lib/leadfinder";
import { verifyEmail } from "@/lib/verification";
import { encryptSecret } from "@/lib/crypto";
import { getRuntimeEnv } from "@/lib/providers/index";
export async function searchAction(formData: FormData) { const { db, user } = await requireUser(); const query = String(formData.get("query") ?? ""); const contacts = await searchOwnContacts(db, query); const urls = String(formData.get("urls") ?? "").split(/\s+/).filter(Boolean); const discovered = urls.length ? await discoverLeads(urls) : []; await setSetting(db, `leadfinder_flash:${user.id}`, JSON.stringify({ contacts, discovered })); revalidatePath("/app/lead-finder"); }
export async function enrichAction(formData: FormData) { const { db, user } = await requireUser(); const email = String(formData.get("email") ?? ""); const [enrichment, verification] = await Promise.all([enrichEmail(db, email), verifyEmail(email, { checkMx: true })]); await setSetting(db, `leadfinder_flash:${user.id}`, JSON.stringify({ enrichment, verification })); revalidatePath("/app/lead-finder"); }
export async function saveEnrichmentAction(formData: FormData) { const { db } = await requireUser(); const provider = String(formData.get("provider") ?? "hunter"); const key = String(formData.get("apiKey") ?? "").trim(); if (!key) return; const env = await getRuntimeEnv(); await run(db, "INSERT INTO enrichment_configs (id,provider,api_key_enc,enabled,created_at) VALUES (?,?,?,1,?)", uid("enr"), provider, await encryptSecret(env.APP_SECRET ?? "", key), nowIso()); revalidatePath("/app/lead-finder"); }
