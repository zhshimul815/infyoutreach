import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/ui-bits";
import { getSetting, q } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { enrichAction, saveEnrichmentAction, searchAction } from "./actions";
export default async function LeadFinderPage() {
  const { db, user } = await requireUser();
  const flashRaw = await getSetting(db, `leadfinder_flash:${user.id}`); let flash: Record<string, unknown> | null = null; try { flash = flashRaw ? JSON.parse(flashRaw) : null; } catch { flash = null; }
  const providers = await q<{ provider: string }>(db, "SELECT provider FROM enrichment_configs WHERE enabled=1");
  return (<div><PageHeader title="Lead Finder" description="Credit-free: search your own contacts, discover prospects from URLs, verify emails free, and optionally enrich with YOUR Hunter/Apollo key. No credits, no reveal limits in this app." />
  <Card className="mb-6"><CardContent className="py-4 text-sm"><strong>Honest limit:</strong> there is no built-in 450M-contact database — a self-hosted open-source app cannot honestly ship one. Lead Finder is discovery + your own data + BYOK enrichment instead.</CardContent></Card>
  {flash ? <Card className="mb-6"><CardHeader><CardTitle className="text-base">Results</CardTitle></CardHeader><CardContent><pre className="max-h-96 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(flash, null, 2)}</pre></CardContent></Card> : null}
  <div className="grid gap-6 lg:grid-cols-2">
    <Card><CardHeader><CardTitle className="text-base">Search + discover</CardTitle></CardHeader><CardContent><form action={searchAction} className="space-y-3"><Input name="query" placeholder="Search your contacts (name, company, email, site)" /><Textarea name="urls" rows={3} placeholder={"Or discover from URLs, one per line / space-separated\nhttps://example-blog.com"} /><Button size="sm" type="submit">Search</Button></form></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Verify + enrich one email</CardTitle></CardHeader><CardContent><form action={enrichAction} className="space-y-3"><Input name="email" type="email" required placeholder="person@example.com" /><Button size="sm" type="submit">Verify (free) + enrich</Button></form><form action={saveEnrichmentAction} className="mt-4 space-y-3 border-t pt-4"><p className="text-sm text-muted-foreground">BYOK enrichment providers configured: {providers.length ? providers.map(p=>p.provider).join(", ") : "none — enrichment will say so plainly."} Keys are encrypted at rest and run on your own account.</p><select name="provider" className="w-full rounded-md border bg-background px-2 py-2 text-sm" aria-label="Enrichment provider"><option value="hunter">Hunter</option><option value="apollo">Apollo</option></select><Input name="apiKey" type="password" placeholder="Your Hunter/Apollo API key" /><Button size="sm" variant="outline" type="submit">Save enrichment key</Button></form></CardContent></Card>
  </div></div>);
}
