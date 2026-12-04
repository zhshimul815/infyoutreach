import type { Db } from "./db";
import { q } from "./db";
import { discoverUrl, type DiscoveryResult } from "./discovery";
import { verifyEmail } from "./verification";
import { decryptSecret } from "./crypto";
import { getRuntimeEnv } from "./providers/index";

/** Lead Finder, credit-free: (1) search your own contacts, (2) URL discovery
 *  (existing engine), (3) optional BYOK enrichment via Hunter/Apollo using
 *  YOUR key on YOUR account — no credits, no reveal limits in this app. */
export async function searchOwnContacts(db: Db, query: string) {
  const like = `%${query}%`;
  return q(db, "SELECT id,email,name,website,company,role_title,status,verification_status FROM contacts WHERE email LIKE ? OR name LIKE ? OR company LIKE ? OR website LIKE ? ORDER BY updated_at DESC LIMIT 200", like, like, like, like);
}
export async function discoverLeads(urls: string[]): Promise<DiscoveryResult[]> {
  const out: DiscoveryResult[] = [];
  for (const u of urls.slice(0, 25)) out.push(await discoverUrl(u));
  return out;
}
export interface EnrichmentResult { email: string; provider: string; found: boolean; data: Record<string, unknown>; note: string; }
export async function enrichEmail(db: Db, email: string, fetchFn: typeof fetch = fetch): Promise<EnrichmentResult> {
  const rows = await q<{ provider: string; api_key_enc: string }>(db, "SELECT provider, api_key_enc FROM enrichment_configs WHERE enabled=1 ORDER BY created_at DESC");
  if (!rows.length) return { email, provider: "none", found: false, data: {}, note: "No enrichment key configured. Add your own Hunter or Apollo key on this page — enrichment then runs on your account, with no credits in infyOutreach." };
  const env = await getRuntimeEnv();
  for (const row of rows) {
    let key = ""; try { key = await decryptSecret(env.APP_SECRET ?? "", row.api_key_enc); } catch { continue; }
    try {
      if (row.provider === "hunter") {
        const res = await fetchFn(`https://api.hunter.io/v2/email-finder?email=${encodeURIComponent(email)}&api_key=${encodeURIComponent(key)}`);
        if (res.ok) { const data = await res.json() as Record<string, unknown>; return { email, provider: "hunter", found: true, data, note: "Returned by Hunter on your own key." }; }
      } else if (row.provider === "apollo") {
        const res = await fetchFn("https://api.apollo.io/api/v1/people/match", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key }, body: JSON.stringify({ email }) });
        if (res.ok) { const data = await res.json() as Record<string, unknown>; return { email, provider: "apollo", found: true, data, note: "Returned by Apollo on your own key." }; }
      }
    } catch { /* try next provider */ }
  }
  return { email, provider: rows[0].provider, found: false, data: {}, note: "Enrichment provider did not return a match (or the request failed)." };
}
export { verifyEmail };
