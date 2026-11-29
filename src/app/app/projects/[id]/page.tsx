import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { getDb, q, q1 } from "@/lib/db";
import { parseJson } from "@/lib/rows";
import { addAssetAction, deleteAssetAction, deleteProjectAction, updateProjectAction } from "../actions";

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const project = await q1<{ id: string; name: string; website: string; description: string; brand_name: string; brand_logo_url: string }>(
    db,
    "SELECT * FROM projects WHERE id = ?",
    id,
  );
  if (!project) notFound();
  const assets = await q<{ id: string; url: string; title: string; description: string; preferred_anchors: string }>(
    db,
    "SELECT * FROM project_assets WHERE project_id = ? ORDER BY created_at",
    id,
  );
  const campaigns = await q<{ id: string; name: string; type: string; status: string }>(
    db,
    "SELECT * FROM campaigns WHERE project_id = ? ORDER BY created_at DESC",
    id,
  );
  const links = await q<{ id: string; live_url: string; target_page: string; anchor_text: string; status: string }>(
    db,
    "SELECT * FROM links WHERE project_id = ? ORDER BY created_at DESC LIMIT 20",
    id,
  );

  return (
    <div>
      <PageHeader title={project.name} description={project.website || "Project home — assets, campaigns and links."}>
        <Button render={<Link href={`/app/campaigns/new?project=${id}`} />}>New campaign</Button>
        <Button variant="outline" render={<Link href={`/app/reports?project=${id}`} />}>Report</Button>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Asset library — the pages you pitch</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {assets.map((a) => (
              <div key={a.id} className="rounded-lg border p-3">
                <p className="font-medium">{a.title || a.url}</p>
                <p className="break-all text-xs text-muted-foreground">{a.url}</p>
                {a.description && <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>}
                {parseJson<string[]>(a.preferred_anchors, []).length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Anchors: {parseJson<string[]>(a.preferred_anchors, []).join(" · ")}
                  </p>
                )}
                <form action={deleteAssetAction.bind(null, id, a.id)} className="mt-2">
                  <Button type="submit" variant="ghost" size="sm">Remove</Button>
                </form>
              </div>
            ))}
            <form action={addAssetAction.bind(null, id)} className="space-y-3 border-t pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="url">Page URL</Label>
                <Input id="url" name="url" required placeholder="https://example.com/guide" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="title">Title</Label>
                <Input id="title" name="title" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adesc">One-line summary (used by templates)</Label>
                <Input id="adesc" name="description" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="preferred_anchors">Preferred anchors (one per line)</Label>
                <Textarea id="preferred_anchors" name="preferred_anchors" rows={2} />
              </div>
              <Button type="submit" size="sm">Add asset</Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Campaigns</CardTitle>
            </CardHeader>
            <CardContent>
              {campaigns.length === 0 ? (
                <p className="text-sm text-muted-foreground">No campaigns in this project yet.</p>
              ) : (
                <ul className="space-y-2">
                  {campaigns.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 text-sm">
                      <Link href={`/app/campaigns/${c.id}`} className="flex-1 font-medium hover:underline">{c.name}</Link>
                      <span className="text-muted-foreground">{c.type}</span>
                      <StatusBadge status={c.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Links</CardTitle>
            </CardHeader>
            <CardContent>
              {links.length === 0 ? (
                <p className="text-sm text-muted-foreground">No link records yet — they appear in the Links section as outreach lands.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Page</TableHead>
                      <TableHead>Anchor</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {links.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="whitespace-normal break-all">{l.live_url || l.target_page}</TableCell>
                        <TableCell className="whitespace-normal">{l.anchor_text}</TableCell>
                        <TableCell className="whitespace-normal"><StatusBadge status={l.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Project settings</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={updateProjectAction.bind(null, id)} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pname">Name</Label>
                  <Input id="pname" name="name" defaultValue={project.name} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pweb">Website</Label>
                  <Input id="pweb" name="website" defaultValue={project.website} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pdesc">Description</Label>
                  <Textarea id="pdesc" name="description" defaultValue={project.description} rows={2} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pbrand">Report brand name</Label>
                  <Input id="pbrand" name="brand_name" defaultValue={project.brand_name} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="plogo">Report logo URL</Label>
                  <Input id="plogo" name="brand_logo_url" defaultValue={project.brand_logo_url} />
                </div>
                <Button type="submit" size="sm">Save</Button>
              </form>
              <form action={deleteProjectAction.bind(null, id)} className="mt-4 border-t pt-4">
                <Button type="submit" variant="destructive" size="sm">Delete project</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
