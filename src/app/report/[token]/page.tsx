import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb, q1 } from "@/lib/db";
import { projectReport } from "@/lib/reports";

/**
 * Public, tokenised, white-label report page (plan §11). Shows the project
 * name only — no product branding, no other data.
 */
export default async function PublicReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const share = await q1<{ project_id: string; revoked: number }>(db, "SELECT * FROM reports WHERE token = ?", token);
  if (!share || share.revoked) notFound();
  const project = await q1<{ name: string; website: string }>(db, "SELECT name, website FROM projects WHERE id = ?", share.project_id);
  if (!project) notFound();
  const report = await projectReport(db, share.project_id);
  if (!report) notFound();
  const rate = report.totals.sent > 0 ? Math.round((report.totals.replied / report.totals.sent) * 1000) / 10 : 0;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold">{project.name} — outreach report</h1>
      <p className="mb-6 text-sm text-muted-foreground">{project.website}</p>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Emails sent", report.totals.sent],
          ["Delivered", report.totals.delivered],
          ["Replies", report.totals.replied],
          ["Reply rate", `${rate}%`],
          ["Links live", report.links.filter((l) => l.status === "live").length],
          ["Links in progress", report.links.filter((l) => l.status !== "live" && l.status !== "lost").length],
          ["Campaigns", report.campaigns.length],
          ["Contacts reached", report.totals.leads],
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
          <CardTitle className="text-base">Campaigns</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {report.campaigns.map((c) => (
            <div key={c.id} className="flex flex-wrap gap-x-4 border-b pb-2 last:border-0">
              <span className="min-w-48 font-medium">{c.name}</span>
              <span>{c.funnel.sent} sent</span>
              <span>{c.funnel.replied} replies</span>
              <span>{c.funnel.outcomes} outcomes</span>
            </div>
          ))}
          {report.links.length > 0 && (
            <div className="pt-3">
              <p className="mb-2 font-medium">Live links</p>
              <ul className="space-y-1">
                {report.links
                  .filter((l) => l.status === "live")
                  .map((l) => (
                    <li key={l.target_page} className="truncate">
                      <a href={l.target_page} className="underline" target="_blank" rel="noreferrer">{l.target_page}</a>
                      <span className="text-muted-foreground"> → {l.live_url}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
