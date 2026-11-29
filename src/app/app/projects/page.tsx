import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/ui-bits";
import { getDb, q } from "@/lib/db";
import { createProjectAction } from "./actions";

export default async function ProjectsPage() {
  const db = await getDb();
  const projects = await q<{ id: string; name: string; website: string; description: string }>(
    db,
    "SELECT * FROM projects ORDER BY created_at DESC",
  );
  return (
    <div>
      <PageHeader title="Projects" description="One project per site or client. Assets, campaigns and links live inside a project." />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="grid content-start gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.id}>
              <CardHeader>
                <CardTitle className="text-base">{p.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>{p.description || "No description."}</p>
                {p.website && <p className="truncate">{p.website}</p>}
                <Button size="sm" render={<Link href={`/app/projects/${p.id}`} />}>Open project</Button>
              </CardContent>
            </Card>
          ))}
          {projects.length === 0 && (
            <p className="text-sm text-muted-foreground">No projects yet — create your first one on the right.</p>
          )}
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">New project</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={createProjectAction} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" required placeholder="My blog" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="website">Website</Label>
                <Input id="website" name="website" placeholder="https://example.com" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" name="description" rows={2} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="brand_name">Report brand name (white-label)</Label>
                <Input id="brand_name" name="brand_name" placeholder="Shown on client reports" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="brand_logo_url">Report logo URL</Label>
                <Input id="brand_logo_url" name="brand_logo_url" placeholder="https://…" />
              </div>
              <Button type="submit" className="w-full">Create project</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
