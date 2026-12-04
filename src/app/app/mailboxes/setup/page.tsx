import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui-bits";
import { getDb, q } from "@/lib/db";
import { checkDns } from "@/lib/dns";
export default async function MailboxSetupPage() {
  const db = await getDb();
  const boxes = await q<{ email: string }>(db, "SELECT email FROM mailboxes ORDER BY created_at");
  const domains = [...new Set(boxes.map(b => b.email.split("@")[1]).filter(Boolean))];
  const checks = []; for (const d of domains.slice(0,5)) checks.push(await checkDns(d));
  return (<div><PageHeader title="Mailbox setup wizard" description="We cannot sell you mailboxes (FoxReach bills those separately) — instead this wizard helps you provision and verify your own, honestly labelled." />
  <div className="space-y-6">
  {["1. Buy a secondary domain (not your main domain) from any registrar.", "2. Create mailboxes: Google Workspace, Microsoft 365, Zoho Mail, or your own SMTP server — follow that provider's own signup; we do not resell accounts.", "3. Publish DNS the provider gives you (MX, SPF, DKIM, DMARC), then check below.", "4. Connect each mailbox in Mailboxes (OAuth for Gmail/Outlook, or SMTP/IMAP credentials), or bulk-import contacts/mailboxes via CSV on the Contacts/Mailboxes pages.", "5. Enable warmup + ramp-up in Deliverability and wait before scaling."].map(s=><Card key={s}><CardContent className="py-4 text-sm">{s}</CardContent></Card>)}
  <Card><CardHeader><CardTitle className="text-base">DNS auto-checks for your domains</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">{checks.length===0?<p className="text-muted-foreground">No mailboxes yet — connect one and its domain will be checked here.</p>:checks.map(c=><div key={c.domain}><p className="font-medium">{c.domain}</p><p>SPF: {c.spf.found?"found":"MISSING — "+c.spf.fix}</p><p>DMARC: {c.dmarc.found?"found":"MISSING — "+c.dmarc.fix}</p><p>DKIM: {c.dkim.note}</p></div>)}</CardContent></Card>
  </div></div>);
}
