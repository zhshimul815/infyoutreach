import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { getDb, q } from "@/lib/db";

export default async function CampaignsPage() {
  const db = await getDb();
  const campaigns = await q<{
    id: string; name: string; type: string; status: string; project_id: string | null;
    leads: number; sent: number; replied: number;
  }>(
    db,
    `SELECT c.*,
       (SELECT COUNT(*) FROM campaign_leads cl WHERE cl.campaign_id = c.id) AS leads,
       (SELECT COUNT(*) FROM messages m WHERE m.campaign_id = c.id AND m.direction = 'outbound' AND m.status IN ('sent','delivered')) AS sent,
       (SELECT COUNT(*) FROM campaign_leads cl WHERE cl.campaign_id = c.id AND cl.status = 'replied') AS replied
     FROM campaigns c ORDER BY c.updated_at DESC`,
  );
  return (
    <div>
      <PageHeader title="Campaigns" description="Every campaign across projects, with its funnel at a glance.">
        <Button render={<Link href="/app/campaigns/new" />}>New campaign</Button>
      </PageHeader>
      <Card>
        <CardContent className="pt-4">
          {campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No campaigns yet. Build one — pick a type, a list, and write the first step.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Leads</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Replied</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="whitespace-normal font-medium">
                      <Link href={`/app/campaigns/${c.id}`} className="hover:underline">{c.name}</Link>
                    </TableCell>
                    <TableCell className="whitespace-normal">{c.type}</TableCell>
                    <TableCell className="whitespace-normal">{c.leads}</TableCell>
                    <TableCell className="whitespace-normal">{c.sent}</TableCell>
                    <TableCell className="whitespace-normal">{c.replied}</TableCell>
                    <TableCell className="whitespace-normal"><StatusBadge status={c.status} /></TableCell>
                    <TableCell className="whitespace-normal text-right">
                      <Button variant="ghost" size="sm" render={<Link href="/app/review" />}>Review</Button>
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
