import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { q, q1 } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { processDueJobs, scheduleDueFollowUps } from "@/lib/engine";
import { getRuntimeEnv } from "@/lib/providers/index";
import { revalidatePath } from "next/cache";
import { Play } from "lucide-react";

async function runQueueAction() {
  "use server";
  const { db } = await requireUser();
  await scheduleDueFollowUps(db);
  await processDueJobs(db, await getRuntimeEnv(), { limit: 50 });
  revalidatePath("/app");
}

export default async function DashboardPage() {
  const { db } = await requireUser();
  const today = new Date().toISOString().slice(0, 10);
  const sentToday = await q1<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM messages WHERE direction='outbound' AND status IN ('sent','delivered') AND substr(created_at,1,10) = ?",
    today,
  );
  const repliesWaiting = await q1<{ n: number }>(db, "SELECT COUNT(*) AS n FROM threads WHERE status = 'open' AND unread > 0");
  const bounces = await q1<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM campaign_leads WHERE status = 'dead'",
  );
  const followUpsDue = await q1<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM campaign_leads WHERE status IN ('sent','paused-ooo') AND next_step_at IS NOT NULL AND next_step_at <= ?",
    new Date().toISOString(),
  );
  const monthStart = today.slice(0, 8) + "01";
  const linksWon = await q1<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM links WHERE status = 'live' AND first_seen_at >= ?",
    monthStart,
  );
  const pendingReview = await q1<{ n: number }>(db, "SELECT COUNT(*) AS n FROM campaign_leads WHERE status = 'pending-review'");
  const mailboxes = await q<{ id: string; label: string; email: string; status: string; sent_today: number; daily_cap: number; health_note: string }>(
    db,
    "SELECT id, label, email, status, sent_today, daily_cap, health_note FROM mailboxes ORDER BY created_at LIMIT 8",
  );
  const campaigns = await q<{ id: string; name: string; type: string; status: string }>(
    db,
    "SELECT id, name, type, status FROM campaigns ORDER BY updated_at DESC LIMIT 8",
  );
  const notifications = await q<{ id: string; title: string; body: string; link: string; created_at: string }>(
    db,
    "SELECT * FROM notifications ORDER BY created_at DESC LIMIT 6",
  );

  const stats = [
    { label: "Sent today", value: sentToday?.n ?? 0 },
    { label: "Replies waiting", value: repliesWaiting?.n ?? 0 },
    { label: "Dead leads to fix", value: bounces?.n ?? 0 },
    { label: "Follow-ups due", value: followUpsDue?.n ?? 0 },
    { label: "Links won this month", value: linksWon?.n ?? 0 },
    { label: "In review queue", value: pendingReview?.n ?? 0 },
  ];

  return (
    <div>
      <PageHeader title="Dashboard" description="Today across every project and mailbox.">
        <form action={runQueueAction}>
          <Button type="submit" variant="outline" size="sm">
            <Play className="mr-1.5 size-4" /> Run send queue now
          </Button>
        </form>
        <Button render={<Link href="/app/campaigns/new" />}>New campaign</Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardContent className="pt-4">
              <p className="text-2xl font-semibold">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Mailbox health</CardTitle>
          </CardHeader>
          <CardContent>
            {mailboxes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No mailboxes yet. <Link href="/app/mailboxes" className="underline">Connect your first mailbox</Link> to start sending.
              </p>
            ) : (
              <ul className="space-y-3">
                {mailboxes.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{m.label}</p>
                      <p className="truncate text-xs text-muted-foreground">{m.email} · {m.sent_today}/{m.daily_cap} today</p>
                      {m.health_note && <p className="text-xs text-destructive">{m.health_note}</p>}
                    </div>
                    <StatusBadge status={m.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent notifications</CardTitle>
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing yet — replies, bounces and link changes will show up here.</p>
            ) : (
              <ul className="space-y-3">
                {notifications.map((n) => (
                  <li key={n.id} className="text-sm">
                    <p className="font-medium">{n.title}</p>
                    <p className="text-xs text-muted-foreground">{n.body} · {new Date(n.created_at).toLocaleString()}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Campaigns</CardTitle>
        </CardHeader>
        <CardContent>
          {campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No campaigns yet. Create a project, import contacts, then build your first campaign.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="whitespace-normal font-medium">{c.name}</TableCell>
                    <TableCell className="whitespace-normal">{c.type}</TableCell>
                    <TableCell className="whitespace-normal"><StatusBadge status={c.status} /></TableCell>
                    <TableCell className="whitespace-normal text-right">
                      <Button variant="ghost" size="sm" render={<Link href={`/app/campaigns/${c.id}`} />}>Open</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
