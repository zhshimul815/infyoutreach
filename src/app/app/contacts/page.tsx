import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { getDb, q, q1 } from "@/lib/db";
import { createContactAction, suppressContactAction } from "./actions";
import { ImportWizard } from "./import-wizard";

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; list?: string }> }) {
  const { q: search, list } = await searchParams;
  const db = await getDb();
  const lists = await q<{ id: string; name: string }>(db, "SELECT * FROM lists ORDER BY created_at DESC");
  let contacts: Array<{ id: string; email: string; name: string; website: string; status: string; verification_status: string; last_contacted_at: string | null }> = [];
  if (list) {
    contacts = await q(
      db,
      `SELECT c.* FROM contacts c JOIN list_contacts lc ON lc.contact_id = c.id WHERE lc.list_id = ? ORDER BY c.created_at DESC LIMIT 300`,
      list,
    );
  } else if (search) {
    contacts = await q(
      db,
      "SELECT * FROM contacts WHERE email LIKE ? OR name LIKE ? ORDER BY created_at DESC LIMIT 300",
      `%${search}%`,
      `%${search}%`,
    );
  } else {
    contacts = await q(db, "SELECT * FROM contacts ORDER BY created_at DESC LIMIT 300");
  }
  const suppressed = await q<{ id: string; email: string; reason: string; created_at: string }>(
    db,
    "SELECT * FROM suppressions ORDER BY created_at DESC LIMIT 50",
  );
  const importJobs = await q<{ id: string; source: string; total: number; imported: number; duplicates: number; invalid: number; undone: number; created_at: string }>(
    db,
    "SELECT * FROM import_jobs ORDER BY created_at DESC LIMIT 5",
  );
  const total = await q1<{ n: number }>(db, "SELECT COUNT(*) AS n FROM contacts");

  return (
    <div>
      <PageHeader title="Contacts" description={`${total?.n ?? 0} contacts. Suppression and the 30-day cooldown guard apply across every campaign.`} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="flex gap-2" action="/app/contacts" method="get">
          <Input name="q" placeholder="Search email or name" defaultValue={search ?? ""} className="w-64" />
          <Button type="submit" variant="outline" size="sm">Search</Button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          <Button variant={!list ? "secondary" : "ghost"} size="sm" render={<Link href="/app/contacts" />}>All</Button>
          {lists.map((l) => (
            <Button key={l.id} variant={list === l.id ? "secondary" : "ghost"} size="sm" render={<Link href={`/app/contacts?list=${l.id}`} />}>
              {l.name}
            </Button>
          ))}
        </div>
      </div>

      <Card>
        <CardContent className="pt-4">
          {contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No contacts here yet. Import a CSV or add one manually.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Website</TableHead>
                  <TableHead>Verified</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last contacted</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="whitespace-normal">
                      <Link href={`/app/contacts/${c.id}`} className="font-medium hover:underline">{c.email}</Link>
                    </TableCell>
                    <TableCell className="whitespace-normal">{c.name}</TableCell>
                    <TableCell className="whitespace-normal break-all">{c.website}</TableCell>
                    <TableCell className="whitespace-normal"><StatusBadge status={c.verification_status} /></TableCell>
                    <TableCell className="whitespace-normal"><StatusBadge status={c.status} /></TableCell>
                    <TableCell className="whitespace-normal">{c.last_contacted_at ? new Date(c.last_contacted_at).toLocaleDateString() : "—"}</TableCell>
                    <TableCell className="whitespace-normal">
                      {c.status === "active" && (
                        <form action={suppressContactAction.bind(null, c.id)}>
                          <Button type="submit" variant="ghost" size="sm">Suppress</Button>
                        </form>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ImportWizard lists={lists} />
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add a contact</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={createContactAction} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" name="email" type="email" required />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="name">Name</Label>
                    <Input id="name" name="name" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="role_title">Role</Label>
                    <Input id="role_title" name="role_title" placeholder="Editor" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="website">Website</Label>
                    <Input id="website" name="website" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="company">Company</Label>
                    <Input id="company" name="company" />
                  </div>
                </div>
                <Button type="submit" size="sm">Add contact</Button>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Suppression list & recent imports</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {suppressed.length === 0 ? (
                <p className="text-muted-foreground">Suppression list is empty.</p>
              ) : (
                <ul className="space-y-1.5">
                  {suppressed.map((s) => (
                    <li key={s.id} className="flex justify-between gap-2">
                      <span className="truncate">{s.email}</span>
                      <span className="text-muted-foreground">{s.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
              {importJobs.length > 0 && (
                <div className="border-t pt-3">
                  <p className="mb-2 font-medium">Recent imports</p>
                  <ul className="space-y-1.5 text-muted-foreground">
                    {importJobs.map((j) => (
                      <li key={j.id}>
                        {j.source}: {j.imported} imported, {j.duplicates} duplicates, {j.invalid} invalid of {j.total}
                        {j.undone ? " (undone)" : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
