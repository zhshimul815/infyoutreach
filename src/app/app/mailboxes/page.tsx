import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { API_PROVIDER_TERMS_WARNING } from "@/lib/config";
import { getDb, q } from "@/lib/db";
import { checkDns, type DnsCheckResult } from "@/lib/dns";
import { PROVIDER_ADAPTERS } from "@/lib/providers/index";
import type { MailboxRow } from "@/lib/rows";
import {
  createProviderMailboxAction,
  createSmtpMailboxAction,
  deleteMailboxAction,
  setMailboxStatusAction,
  updateMailboxAction,
} from "./actions";
import { TestButton } from "./test-button";

const API_KINDS = ["resend", "ses", "brevo", "mailersend", "cloudflare"];

export default async function MailboxesPage({ searchParams }: { searchParams: Promise<{ dns?: string }> }) {
  const { dns: dnsMailboxId } = await searchParams;
  const db = await getDb();
  const mailboxes = await q<MailboxRow & { provider_kind: string | null }>(
    db,
    `SELECT m.*, p.kind AS provider_kind FROM mailboxes m LEFT JOIN providers p ON p.id = m.provider_id ORDER BY m.created_at`,
  );
  let dnsResult: DnsCheckResult | null = null;
  let dnsEmail = "";
  if (dnsMailboxId) {
    const target = mailboxes.find((m) => m.id === dnsMailboxId);
    if (target) {
      dnsEmail = target.email;
      dnsResult = await checkDns(target.email.split("@")[1] ?? "");
    }
  }
  const inputCls = "w-full rounded-md border bg-background px-2 py-2 text-sm";

  return (
    <div>
      <PageHeader
        title="Mailboxes & providers"
        description="Mailbox providers (Gmail, Outlook, SMTP/IMAP) are the recommended route for cold outreach. API providers work, but their terms prohibit unsolicited email — the warning rides on every cold campaign that uses them."
      />
      <div className="space-y-4">
        {mailboxes.length === 0 && (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No mailboxes yet. Connect Gmail or Outlook, add an SMTP mailbox, or plug in an API provider below.
            </CardContent>
          </Card>
        )}
        {mailboxes.map((m) => {
          const kind = m.kind === "provider" ? (m.provider_kind ?? "provider") : m.kind;
          const isApi = API_KINDS.includes(kind);
          return (
            <Card key={m.id}>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="text-base">
                  {m.label} <span className="font-normal text-muted-foreground">· {m.email}</span>
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{kind}</Badge>
                  {isApi && <Badge variant="destructive">terms warning</Badge>}
                  <StatusBadge status={m.status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {isApi && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">{API_PROVIDER_TERMS_WARNING}</p>}
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span>Today: {m.sent_today}/{m.daily_cap}</span>
                  <span>Hourly cap: {m.hourly_cap}</span>
                  <span>Window: {m.window_start}–{m.window_end} ({m.timezone})</span>
                  {m.ramp_up ? <span>Ramp-up on (day {m.ramp_started_at ? Math.max(1, Math.floor((Date.now() - new Date(m.ramp_started_at).getTime()) / 86400000) + 1) : 1})</span> : null}
                  {m.health_note ? <span className="text-destructive">{m.health_note}</span> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <TestButton mailboxId={m.id} />
                  <Button variant="ghost" size="sm" render={<Link href={`/app/mailboxes?dns=${m.id}`} />}>Check SPF / DKIM / DMARC</Button>
                  {m.status === "active" ? (
                    <form action={setMailboxStatusAction.bind(null, m.id, "paused")}>
                      <Button type="submit" variant="ghost" size="sm">Pause</Button>
                    </form>
                  ) : (
                    <form action={setMailboxStatusAction.bind(null, m.id, "active")}>
                      <Button type="submit" variant="ghost" size="sm">Activate</Button>
                    </form>
                  )}
                  <form action={deleteMailboxAction.bind(null, m.id)}>
                    <Button type="submit" variant="ghost" size="sm">Remove</Button>
                  </form>
                </div>
                <form action={updateMailboxAction.bind(null, m.id)} className="grid gap-3 border-t pt-4 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="space-y-1">
                    <Label>Daily cap</Label>
                    <Input name="dailyCap" type="number" min={1} max={500} defaultValue={m.daily_cap} />
                  </div>
                  <div className="space-y-1">
                    <Label>Hourly cap</Label>
                    <Input name="hourlyCap" type="number" min={1} max={100} defaultValue={m.hourly_cap} />
                  </div>
                  <div className="space-y-1">
                    <Label>Window start</Label>
                    <Input name="windowStart" type="time" defaultValue={m.window_start} />
                  </div>
                  <div className="space-y-1">
                    <Label>Window end</Label>
                    <Input name="windowEnd" type="time" defaultValue={m.window_end} />
                  </div>
                  <div className="space-y-1">
                    <Label>Timezone</Label>
                    <Input name="timezone" defaultValue={m.timezone} />
                  </div>
                  <div className="space-y-1 sm:col-span-2 lg:col-span-4">
                    <Label>Signature (appended to every send)</Label>
                    <Textarea name="signature" rows={2} defaultValue={m.signature} />
                  </div>
                  <label className="flex items-end gap-2 pb-2 text-sm">
                    <input type="checkbox" name="rampEnabled" defaultChecked={!!m.ramp_up} className="size-4" />
                    Ramp-up mode
                  </label>
                  <div className="flex items-end">
                    <Button type="submit" size="sm">Save settings</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {dnsResult && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">DNS health for {dnsEmail.split("@")[1]}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {(
              [
                ["SPF", dnsResult.spf.found, dnsResult.spf.record || "No SPF record found.", dnsResult.spf.fix],
                ["DMARC", dnsResult.dmarc.found, dnsResult.dmarc.record || "No DMARC record found.", dnsResult.dmarc.fix],
              ] as Array<[string, boolean, string, string]>
            ).map(([label, ok, detail, fix]) => (
              <div key={label} className="flex gap-3">
                <Badge variant={ok ? "secondary" : "destructive"}>{ok ? "pass" : "fix"}</Badge>
                <div>
                  <p className="font-medium">{label}</p>
                  <p className="text-muted-foreground">{detail}</p>
                  {fix ? <p className="text-muted-foreground">Fix: {fix}</p> : null}
                </div>
              </div>
            ))}
            <div className="flex gap-3">
              <Badge variant={dnsResult.dkim.foundSelectors.length > 0 ? "secondary" : "destructive"}>
                {dnsResult.dkim.foundSelectors.length > 0 ? "pass" : "fix"}
              </Badge>
              <div>
                <p className="font-medium">DKIM</p>
                <p className="text-muted-foreground">
                  Checked selectors: {dnsResult.dkim.checkedSelectors.join(", ") || "none"} — found:{" "}
                  {dnsResult.dkim.foundSelectors.join(", ") || "none"}. {dnsResult.dkim.note}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Connect Gmail / Outlook</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              OAuth sign-in with your own Google/Microsoft app credentials (set GOOGLE_CLIENT_ID/SECRET or
              MICROSOFT_CLIENT_ID/SECRET as Worker secrets). Tokens are encrypted at rest and write-only.
            </p>
            <div className="flex gap-2">
              <Button render={<Link href="/api/oauth/gmail/start" prefetch={false} />}>Connect Gmail</Button>
              <Button variant="outline" render={<Link href="/api/oauth/outlook/start" prefetch={false} />}>Connect Outlook</Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add SMTP / IMAP mailbox</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={createSmtpMailboxAction} className="space-y-3">
              <Input name="label" placeholder="Label (e.g. Outreach — main)" />
              <Input name="email" type="email" required placeholder="From email" />
              <Input name="name" placeholder="From name" />
              <div className="grid grid-cols-3 gap-2">
                <Input name="host" required placeholder="SMTP host" className="col-span-2" />
                <Input name="port" type="number" defaultValue={587} />
              </div>
              <Input name="username" placeholder="SMTP username" />
              <Input name="password" type="password" placeholder="SMTP password / app password" />
              <div className="grid grid-cols-3 gap-2">
                <Input name="imapHost" placeholder="IMAP host (for replies)" className="col-span-2" />
                <Input name="imapPort" type="number" defaultValue={993} />
              </div>
              <Button type="submit" size="sm">Add SMTP mailbox</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add an API provider</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={createProviderMailboxAction} className="space-y-3">
              <select name="kind" className={inputCls} defaultValue="resend" aria-label="Provider">
                {Object.keys(PROVIDER_ADAPTERS).filter((k) => API_KINDS.includes(k)).map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
              <Input name="label" placeholder="Label" />
              <Input name="email" type="email" required placeholder="From email (verified on the provider)" />
              <Input name="name" placeholder="From name" />
              <Textarea
                name="credentials"
                rows={3}
                placeholder='Credentials as JSON, e.g. {"apiKey":"…"} — SES: {"accessKeyId":"…","secretAccessKey":"…","region":"…"}'
              />
              <p className="text-xs text-muted-foreground">
                Stored encrypted (AES-GCM) and never shown again. Cloudflare Email Sending needs no key — it uses the
                send_email binding; see docs/providers/cloudflare-email.md.
              </p>
              <Button type="submit" size="sm">Add provider mailbox</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
