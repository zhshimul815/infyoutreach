import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { getDb, q } from "@/lib/db";
import { addLinkAction, checkLinkAction, reOutreachAction, setLinkStatusAction } from "./actions";

const STAGES = ["prospecting", "outreach", "negotiating", "agreed", "live", "lost"];

export default async function LinksPage() {
  const db = await getDb();
  const links = await q<{
    id: string; target_page: string; target_url: string; anchor_text: string; rel: string;
    status: string; http_status: number; last_checked_at: string | null; anchor: string; project_name: string;
  }>(
    db,
    `SELECT l.*, a.title AS anchor, p.name AS project_name FROM links l
     LEFT JOIN project_assets a ON a.id = l.asset_id LEFT JOIN projects p ON p.id = l.project_id
     ORDER BY l.updated_at DESC LIMIT 300`,
  );
  const assets = await q<{ id: string; title: string; url: string; project_id: string }>(db, "SELECT * FROM project_assets ORDER BY created_at");
  const projects = await q<{ id: string; name: string }>(db, "SELECT * FROM projects ORDER BY name");
  const byStage = new Map<string, number>();
  for (const l of links) byStage.set(l.status, (byStage.get(l.status) ?? 0) + 1);

  return (
    <div>
      <PageHeader
        title="Links"
        description="The backlink pipeline: prospecting → outreach → negotiating → agreed → live. Live links are re-checked on the daily cron; a lost link raises an alert and a re-outreach task."
      />
      <div className="mb-6 grid grid-cols-3 gap-3 md:grid-cols-6">
        {STAGES.map((s) => (
          <Card key={s}>
            <CardContent className="pt-4 text-center">
              <p className="text-2xl font-semibold">{byStage.get(s) ?? 0}</p>
              <p className="text-xs capitalize text-muted-foreground">{s}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardContent className="pt-4">
            {links.length === 0 ? (
              <p className="text-sm text-muted-foreground">No link opportunities yet. Add a target page, or move campaign leads through the pipeline.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Target page</TableHead>
                    <TableHead>Your page</TableHead>
                    <TableHead>Anchor / rel</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last check</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {links.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="whitespace-normal break-all">
                        <a href={l.target_page} target="_blank" rel="noreferrer" className="hover:underline">{l.target_page}</a>
                        <span className="block text-xs text-muted-foreground">{l.project_name}</span>
                      </TableCell>
                      <TableCell className="whitespace-normal break-all">{l.target_url || l.anchor}</TableCell>
                      <TableCell className="whitespace-normal">
                        {l.anchor_text || "—"} {l.rel && <span className="text-muted-foreground">({l.rel})</span>}
                      </TableCell>
                      <TableCell className="whitespace-normal"><StatusBadge status={l.status} /></TableCell>
                      <TableCell className="whitespace-normal">
                        {l.last_checked_at ? `${new Date(l.last_checked_at).toLocaleDateString()} · HTTP ${l.http_status}` : "never"}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <div className="flex gap-1">
                          <form action={checkLinkAction.bind(null, l.id)}>
                            <Button type="submit" variant="outline" size="sm">Check now</Button>
                          </form>
                          {l.status !== "live" && (
                            <form action={setLinkStatusAction.bind(null, l.id, "live")}>
                              <Button type="submit" variant="ghost" size="sm">Mark live</Button>
                            </form>
                          )}
                          {l.status === "lost" && (
                            <form action={reOutreachAction.bind(null, l.id)}>
                              <Button type="submit" variant="ghost" size="sm">Re-outreach task</Button>
                            </form>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Add a link opportunity</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={addLinkAction} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="targetPage">Target page (their page that should link to you)</Label>
                <Input id="targetPage" name="targetPage" required placeholder="https://their-site.com/resources" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assetId">Your page</Label>
                <select id="assetId" name="assetId" className="w-full rounded-md border bg-background px-2 py-2 text-sm">
                  <option value="">—</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>{a.title || a.url}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="projectId">Project</Label>
                <select id="projectId" name="projectId" className="w-full rounded-md border bg-background px-2 py-2 text-sm">
                  <option value="">—</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm">Add opportunity</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
