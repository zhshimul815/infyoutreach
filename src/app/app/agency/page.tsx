import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/ui-bits";
import { getDb, q } from "@/lib/db";
export default async function AgencyPage() {
  const db = await getDb();
  const projects = await q<{ id: string; name: string; website: string; brand_name: string; campaigns: number; contacts: number }>(db, `SELECT p.*, (SELECT COUNT(*) FROM campaigns c WHERE c.project_id=p.id) AS campaigns, (SELECT COUNT(*) FROM links l WHERE l.project_id=p.id) AS contacts FROM projects p ORDER BY p.created_at DESC`);
  const members = await q<{ id: string; email: string; name: string; role: string }>(db, "SELECT id,email,name,role FROM users ORDER BY created_at");
  const invites = await q<{ id: string; email: string; role: string; accepted_at: string | null }>(db, "SELECT * FROM team_invites ORDER BY created_at DESC LIMIT 20");
  return (<div><PageHeader title="Agency mode" description="Every project is a workspace. Unlimited workspaces, unlimited team invites, per-project white-label branding — no Agency-plan gate, no per-seat price." />
  <div className="grid gap-6 lg:grid-cols-2">
  <Card><CardHeader><CardTitle className="text-base">Workspaces ({projects.length})</CardTitle></CardHeader><CardContent>{projects.length===0?<p className="text-sm text-muted-foreground">No projects yet.</p>:<Table><TableHeader><TableRow><TableHead>Workspace</TableHead><TableHead>Brand</TableHead><TableHead>Campaigns</TableHead><TableHead /></TableRow></TableHeader><TableBody>{projects.map(pr=><TableRow key={pr.id}><TableCell className="whitespace-normal font-medium">{pr.name}<span className="block text-xs text-muted-foreground">{pr.website}</span></TableCell><TableCell className="whitespace-normal">{pr.brand_name || "—"}</TableCell><TableCell>{pr.campaigns}</TableCell><TableCell className="text-right"><Button variant="ghost" size="sm" render={<Link href={`/app/projects/${pr.id}`} />}>Manage / branding</Button></TableCell></TableRow>)}</TableBody></Table>}<p className="mt-3 text-xs text-muted-foreground">White-label: set brand name + logo per project (Manage) — client reports and share links use it. Create unlimited projects from Projects.</p></CardContent></Card>
  <Card><CardHeader><CardTitle className="text-base">Team ({members.length})</CardTitle></CardHeader><CardContent><ul className="space-y-2 text-sm">{members.map(m=><li key={m.id} className="flex gap-2"><span className="flex-1">{m.name || m.email} <span className="text-muted-foreground">({m.email})</span></span><Badge variant="outline">{m.role}</Badge></li>)}</ul><p className="mt-3 text-sm text-muted-foreground">Pending invites: {invites.filter(i=>!i.accepted_at).length}. Invite unlimited members from Settings → Team (owner only).</p><Button variant="outline" size="sm" render={<Link href="/app/settings" />}>Open Settings</Button></CardContent></Card>
  </div></div>);
}
