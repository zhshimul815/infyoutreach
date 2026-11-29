import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, pct } from "@/components/ui-bits";
import { getDb, q } from "@/lib/db";
import { projectReport } from "@/lib/reports";
import { createShareLinkAction, revokeShareLinkAction } from "./actions";
import { ShareLinkButton } from "./share-button";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { project } = await searchParams;
  const db = await getDb();
  const projects = await q<{ id: string; name: string }>(db, "SELECT id, name FROM projects ORDER BY name");
  const active = projects.find((p) => p.id === project) ?? projects[0];
  const report = active ? await projectReport(db, active.id) : null;
  const shares = active
    ? await q<{ id: string; token: string; revoked: number; created_at: string }>(
        db,
        "SELECT * FROM reports WHERE project_id = ? ORDER BY created_at DESC",
        active.id,
      )
    : [];

  return (
    <div>
      <PageHeader title="Reports" description="White-label client reports: funnel, reply rate, links won — no product branding on shared pages.">
        {active && (
          <div className="flex gap-2">
            <Button variant="outline" render={<Link href={`/api/reports/${active.id}/export?format=csv`} />}>Download CSV</Button>
            <Button variant="outline" render={<Link href={`/api/reports/${active.id}/export?format=pdf`} />}>Download PDF</Button>
            <ShareLinkButton projectId={active.id} />
          </div>
        )}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {projects.map((p) => (
          <Button key={p.id} variant={active?.id === p.id ? "secondary" : "ghost"} size="sm" render={<Link href={`/app/reports?project=${p.id}`} />}>
            {p.name}
          </Button>
        ))}
      </div>
      {!active || !report ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">Create a project to see its report.</CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {[
              ["Campaigns", report.campaigns.length],
              ["Sent", report.totals.sent],
              ["Delivered", report.totals.delivered],
              ["Replied", report.totals.replied],
              ["Reply rate", pct(report.totals.replied, report.totals.sent)],
              ["Links live", report.links.filter((l) => l.status === "live").length],
            ].map(([label, value]) => (
              <Card key={label}>
                <CardContent className="pt-4">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold">{value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Per campaign</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {report.campaigns.length === 0 && <p className="text-muted-foreground">No campaigns in this project yet.</p>}
              {report.campaigns.map((c) => (
                <div key={c.id} className="flex flex-wrap gap-x-4 gap-y-1 border-b pb-2 last:border-0">
                  <span className="min-w-48 font-medium">{c.name}</span>
                  <span>{c.funnel.sent} sent</span>
                  <span>{c.funnel.replied} replies ({pct(c.funnel.replied, c.funnel.sent)})</span>
                  <span>{c.funnel.outcomes} outcomes</span>
                  <span className="text-muted-foreground">{c.type}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Share links</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {shares.length === 0 && <p className="text-muted-foreground">No share links yet — create one to give a client a read-only report page.</p>}
              {shares.map((s) => (
                <div key={s.id} className="flex items-center gap-3">
                  <code className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs">/report/{s.token}</code>
                  {s.revoked ? (
                    <span className="text-muted-foreground">revoked</span>
                  ) : (
                    <>
                      <Button variant="ghost" size="sm" render={<Link href={`/report/${s.token}`} />}>Open</Button>
                      <form action={revokeShareLinkAction.bind(null, s.id)}>
                        <Button type="submit" variant="ghost" size="sm">Revoke</Button>
                      </form>
                    </>
                  )}
                </div>
              ))}
              <form
                action={async () => {
                  "use server";
                  await createShareLinkAction(active.id);
                }}
              >
                <Button type="submit" variant="outline" size="sm">New share link</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
