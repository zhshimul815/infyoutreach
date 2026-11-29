import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { getDb, q, q1 } from "@/lib/db";
import { parseJson } from "@/lib/rows";
import { deleteContactAction, suppressContactAction, unsuppressContactAction, updateContactAction, verifyContactAction } from "../actions";

export default async function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const contact = await q1<{
    id: string; email: string; name: string; website: string; company: string; role_title: string;
    custom: string; status: string; verification_status: string; verification_reason: string;
    last_contacted_at: string | null; created_at: string;
  }>(db, "SELECT * FROM contacts WHERE id = ?", id);
  if (!contact) notFound();
  const events = await q<{ id: string; kind: string; detail: string; created_at: string; campaign_id: string | null }>(
    db,
    "SELECT * FROM message_events WHERE contact_id = ? ORDER BY created_at DESC LIMIT 50",
    id,
  );
  const messages = await q<{ id: string; direction: string; subject: string; status: string; classification: string; created_at: string }>(
    db,
    "SELECT * FROM messages WHERE contact_id = ? ORDER BY created_at DESC LIMIT 30",
    id,
  );
  const campaigns = await q<{ id: string; name: string; status: string; outcome: string }>(
    db,
    `SELECT cl.id, c.name, cl.status, cl.outcome FROM campaign_leads cl JOIN campaigns c ON c.id = cl.campaign_id
     WHERE cl.contact_id = ? ORDER BY cl.created_at DESC`,
    id,
  );
  const custom = parseJson<Record<string, unknown>>(contact.custom, {});

  return (
    <div>
      <PageHeader title={contact.email} description={contact.name || "Contact"}>
        <form action={verifyContactAction.bind(null, id)}>
          <Button type="submit" variant="outline" size="sm">Re-verify email</Button>
        </form>
        {contact.status === "active" ? (
          <form action={suppressContactAction.bind(null, id)}>
            <Button type="submit" variant="outline" size="sm">Suppress</Button>
          </form>
        ) : (
          <form action={unsuppressContactAction.bind(null, id)}>
            <Button type="submit" variant="outline" size="sm">Unsuppress</Button>
          </form>
        )}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>
                Status <StatusBadge status={contact.status} /> · Verification{" "}
                <StatusBadge status={contact.verification_status} />
              </p>
              <p className="text-muted-foreground">{contact.verification_reason}</p>
              <p>Last contacted: {contact.last_contacted_at ? new Date(contact.last_contacted_at).toLocaleString() : "never"}</p>
              {Object.entries(custom).length > 0 && (
                <div className="border-t pt-3">
                  <p className="mb-1 font-medium">Custom / prospect fields</p>
                  <ul className="space-y-1 text-muted-foreground">
                    {Object.entries(custom).map(([k, v]) => (
                      <li key={k}>
                        <span className="font-medium text-foreground">{k}:</span> {String(v)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <form action={updateContactAction.bind(null, id)} className="space-y-3 border-t pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="name">Name</Label>
                    <Input id="name" name="name" defaultValue={contact.name} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="role_title">Role</Label>
                    <Input id="role_title" name="role_title" defaultValue={contact.role_title} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="website">Website</Label>
                    <Input id="website" name="website" defaultValue={contact.website} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="company">Company</Label>
                    <Input id="company" name="company" defaultValue={contact.company} />
                  </div>
                </div>
                <Button type="submit" size="sm">Save changes</Button>
              </form>
              <form action={deleteContactAction.bind(null, id)} className="border-t pt-3">
                <Button type="submit" variant="destructive" size="sm">Delete contact</Button>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Campaign history</CardTitle>
            </CardHeader>
            <CardContent>
              {campaigns.length === 0 ? (
                <p className="text-sm text-muted-foreground">Never in a campaign.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {campaigns.map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <span className="flex-1">{c.name}</span>
                      <StatusBadge status={c.status} />
                      {c.outcome && <span className="text-muted-foreground">{c.outcome}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Messages</CardTitle>
            </CardHeader>
            <CardContent>
              {messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">No messages yet.</p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {messages.map((m) => (
                    <li key={m.id} className="border-b pb-2 last:border-0">
                      <p className="font-medium">{m.direction === "inbound" ? "← " : "→ "}{m.subject || "(no subject)"}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(m.created_at).toLocaleString()} · {m.status}
                        {m.classification ? ` · ${m.classification}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Activity timeline</CardTitle>
            </CardHeader>
            <CardContent>
              {events.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {events.map((e) => (
                    <li key={e.id} className="flex gap-2">
                      <span className="w-24 shrink-0 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleDateString()}</span>
                      <span className="font-medium">{e.kind}</span>
                      <span className="text-muted-foreground">{e.detail}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                Back to <Link href="/app/contacts" className="underline">all contacts</Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
