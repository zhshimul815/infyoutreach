import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge, pct } from "@/components/ui-bits";
import { getDb, q, q1 } from "@/lib/db";
import { campaignFunnel } from "@/lib/reports";
import { getCampaignType } from "@/lib/campaign-types";
import type { CampaignRow } from "@/lib/rows";
import { addLeadsFromListAction, deleteCampaignAction, processQueueAction, setCampaignStatusAction } from "../actions";
import { DeadLeadActions } from "./dead-lead-actions";

export default async function CampaignDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { id } = await params;
  const { status } = await searchParams;
  const db = await getDb();
  const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", id);
  if (!campaign) notFound();
  const funnel = await campaignFunnel(db, id);
  const steps = await q<{ id: string; position: number; kind: string; subject: string; delay_business_days: number; condition: string; task_label: string }>(
    db,
    "SELECT * FROM campaign_steps WHERE campaign_id = ? ORDER BY position",
    id,
  );
  const variants = await q<{ id: string; step_id: string; label: string; subject: string; sends: number; replies: number }>(
    db,
    "SELECT v.* FROM campaign_variants v JOIN campaign_steps s ON s.id = v.step_id WHERE s.campaign_id = ?",
    id,
  );
  const leads = await q<{
    id: string; status: string; outcome: string; current_step: number; contact_id: string;
    email: string; name: string; website: string; drop_reason: string;
  }>(
    db,
    `SELECT cl.*, c.email, c.name, c.website FROM campaign_leads cl JOIN contacts c ON c.id = cl.contact_id
     WHERE cl.campaign_id = ? ${status ? "AND cl.status = ?" : ""} ORDER BY cl.created_at DESC LIMIT 300`,
    ...(status ? [id, status] : [id]),
  );
  const dead = await q<{ id: string; email: string; drop_reason: string; detail: string }>(
    db,
    `SELECT cl.id, c.email, cl.drop_reason,
       (SELECT detail FROM message_events e WHERE e.campaign_lead_id = cl.id AND e.kind IN ('bounced','failed') ORDER BY e.created_at DESC LIMIT 1) AS detail
     FROM campaign_leads cl JOIN contacts c ON c.id = cl.contact_id
     WHERE cl.campaign_id = ? AND cl.status = 'dead' ORDER BY cl.updated_at DESC`,
    id,
  );
  const lists = await q<{ id: string; name: string }>(db, "SELECT * FROM lists ORDER BY name");
  const typeInfo = getCampaignType(campaign.type);

  return (
    <div>
      <PageHeader title={campaign.name} description={`${typeInfo.label} · ${typeInfo.family}`}>
        <Button render={<Link href="/app/review" />}>Open Review Queue</Button>
        {campaign.status === "draft" || campaign.status === "paused" ? (
          <form action={setCampaignStatusAction.bind(null, id, "sending")}>
            <Button type="submit" variant="outline">{campaign.status === "paused" ? "Resume" : "Start sending"}</Button>
          </form>
        ) : (
          <form action={setCampaignStatusAction.bind(null, id, "paused")}>
            <Button type="submit" variant="outline">Pause</Button>
          </form>
        )}
        <form
          action={async () => {
            "use server";
            await processQueueAction();
          }}
        >
          <Button type="submit" variant="ghost">Process queue now</Button>
        </form>
      </PageHeader>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {[
          ["Leads", funnel.leads],
          ["Sent", funnel.sent],
          ["Delivered", funnel.delivered],
          ["Opened", funnel.opened],
          ["Replied", funnel.replied],
          ["Reply rate", pct(funnel.replied, funnel.sent)],
          ["Bounced", funnel.bouncedHard + funnel.bouncedSoft],
          ["Links won", funnel.outcomes],
        ].map(([label, value]) => (
          <Card key={label}>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle className="text-base">Leads</CardTitle>
              <div className="flex gap-1.5 text-sm">
                {["", "pending-review", "approved", "queued", "active", "replied", "dead", "dropped"].map((s) => (
                  <Link
                    key={s || "all"}
                    href={s ? `/app/campaigns/${id}?status=${s}` : `/app/campaigns/${id}`}
                    className={`rounded-md px-2 py-1 ${(status ?? "") === s ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/60"}`}
                  >
                    {s || "all"}
                  </Link>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {leads.length === 0 ? (
                <p className="text-sm text-muted-foreground">No leads in this view.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Email</TableHead>
                      <TableHead>Site</TableHead>
                      <TableHead>Step</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Stage</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leads.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="whitespace-normal">
                          <Link href={`/app/contacts/${l.contact_id}`} className="hover:underline">{l.email}</Link>
                        </TableCell>
                        <TableCell className="whitespace-normal break-all">{l.website}</TableCell>
                        <TableCell className="whitespace-normal">{l.current_step + 1}</TableCell>
                        <TableCell className="whitespace-normal"><StatusBadge status={l.status} /></TableCell>
                        <TableCell className="whitespace-normal">{l.outcome}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <form
                className="mt-4 flex gap-2 border-t pt-4"
                action={async (formData: FormData) => {
                  "use server";
                  await addLeadsFromListAction(id, String(formData.get("listId") ?? ""));
                }}
              >
                <select name="listId" className="flex-1 rounded-md border bg-background px-2 py-2 text-sm" aria-label="List to add">
                  <option value="">Add leads from a list…</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
                <Button type="submit" variant="outline" size="sm">Add leads</Button>
              </form>
            </CardContent>
          </Card>

          {dead.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Delivery report — dead leads</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  These leads bounced or failed. Fix the address and re-queue, find a different contact on the site, or
                  drop the lead with a reason.
                </p>
                {dead.map((d) => (
                  <div key={d.id} className="border-b pb-3 last:border-0">
                    <p className="text-sm font-medium">{d.email}</p>
                    <p className="mb-2 text-xs text-muted-foreground">{d.detail || d.drop_reason || "Delivery failed"}</p>
                    <DeadLeadActions leadId={d.id} email={d.email} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sequence</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {steps.map((s) => (
                <div key={s.id} className="border-b pb-3 last:border-0">
                  <p className="text-sm font-medium">
                    Step {s.position + 1} · {s.kind}
                    {s.position > 0 && ` · +${s.delay_business_days} business days · if ${s.condition}`}
                  </p>
                  <p className="text-sm text-muted-foreground">{s.kind === "task" ? s.task_label : s.subject}</p>
                  {variants
                    .filter((v) => v.step_id === s.id)
                    .map((v) => (
                      <p key={v.id} className="mt-1 text-xs text-muted-foreground">
                        Variant {v.label}: {v.subject} — {v.sends} sends, {v.replies} replies
                      </p>
                    ))}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Danger zone</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={deleteCampaignAction.bind(null, id)}>
                <Button type="submit" variant="destructive" size="sm">Delete campaign</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
