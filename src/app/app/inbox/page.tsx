import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, StatusBadge } from "@/components/ui-bits";
import { getDb, q, q1 } from "@/lib/db";
import { assignThreadAction, pollInboxAction, replyToThreadAction, setThreadStatusAction, snoozeThreadAction } from "./actions";

const FILTERS = ["open", "interested", "not-interested", "ooo", "referral", "snoozed", "closed", "all"];

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ filter?: string; thread?: string }> }) {
  const { filter = "open", thread: threadId } = await searchParams;
  const db = await getDb();
  const threads = await q<{
    id: string; subject: string; classification: string; status: string; last_message_at: string;
    email: string; campaign_name: string;
  }>(
    db,
    `SELECT t.*, c.email, cm.name AS campaign_name FROM threads t
     LEFT JOIN contacts c ON c.id = t.contact_id LEFT JOIN campaigns cm ON cm.id = t.campaign_id
     WHERE (? = 'all' OR t.status = ? OR t.classification = ?) ORDER BY t.last_message_at DESC LIMIT 200`,
    filter,
    filter,
    filter,
  );
  const users = await q<{ id: string; name: string; email: string }>(db, "SELECT id, name, email FROM users ORDER BY created_at");
  const active = threadId ? await q1<{ id: string; thread_key: string; subject: string; classification: string; status: string; contact_id: string | null }>(db, "SELECT * FROM threads WHERE id = ?", threadId) : null;
  const threadMessages = active
    ? await q<{ id: string; direction: string; subject: string; body_text: string; classification: string; created_at: string }>(
        db,
        "SELECT * FROM messages WHERE thread_key = ? ORDER BY created_at",
        active.thread_key,
      )
    : [];

  return (
    <div>
      <PageHeader title="Inbox" description="Every reply across every mailbox, classified. Sequences pause automatically on reply.">
        <form
          action={async () => {
            "use server";
            await pollInboxAction();
          }}
        >
          <Button type="submit" variant="outline">Poll mailboxes now</Button>
        </form>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <Button key={f} variant={filter === f ? "secondary" : "ghost"} size="sm" render={<Link href={`/app/inbox?filter=${f}`} />}>
            {f}
          </Button>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card className="max-h-[75vh] overflow-auto">
          <CardContent className="space-y-1 pt-4">
            {threads.length === 0 && <p className="text-sm text-muted-foreground">No threads in this view.</p>}
            {threads.map((t) => (
              <Link
                key={t.id}
                href={`/app/inbox?filter=${filter}&thread=${t.id}`}
                className={`block rounded-md px-2 py-2 text-sm ${active?.id === t.id ? "bg-muted" : "hover:bg-muted/60"}`}
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{t.email || "Unknown sender"}</span>
                  <StatusBadge status={t.classification || t.status} />
                </span>
                <span className="block truncate text-muted-foreground">{t.subject}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {t.campaign_name} · {t.last_message_at ? new Date(t.last_message_at).toLocaleString() : ""}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
        {active ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{active.subject}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={active.classification || active.status} />
                <span className="flex-1" />
                {["interested", "referral", "not-interested", "closed"].map((s) => (
                  <form key={s} action={setThreadStatusAction.bind(null, active.id, s)}>
                    <Button type="submit" variant="outline" size="sm">{s}</Button>
                  </form>
                ))}
                <form action={snoozeThreadAction.bind(null, active.id, 3)}>
                  <Button type="submit" variant="ghost" size="sm">Snooze 3 days</Button>
                </form>
                <form
                  action={async (formData: FormData) => {
                    "use server";
                    await assignThreadAction(active.id, String(formData.get("userId") ?? ""));
                  }}
                  className="flex gap-1"
                >
                  <select name="userId" className="rounded-md border bg-background px-2 py-1.5 text-sm" aria-label="Assign to">
                    <option value="">Unassigned</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name || u.email}</option>
                    ))}
                  </select>
                  <Button type="submit" variant="ghost" size="sm">Assign</Button>
                </form>
              </div>
              <div className="space-y-3">
                {threadMessages.map((m) => (
                  <div key={m.id} className={`rounded-md p-3 text-sm ${m.direction === "inbound" ? "bg-muted/60" : "bg-primary/5"}`}>
                    <p className="mb-1 text-xs text-muted-foreground">
                      {m.direction === "inbound" ? "Them" : "You"} · {new Date(m.created_at).toLocaleString()}
                      {m.classification ? ` · ${m.classification}` : ""}
                    </p>
                    <p className="whitespace-pre-wrap">{m.body_text}</p>
                  </div>
                ))}
              </div>
              <form
                action={async (formData: FormData) => {
                  "use server";
                  await replyToThreadAction(active.id, String(formData.get("body") ?? ""));
                }}
                className="space-y-2 border-t pt-4"
              >
                <Textarea name="body" rows={5} placeholder="Write a reply — sent from the thread's mailbox" required />
                <Button type="submit" size="sm">Send reply</Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">Pick a thread to read and reply.</CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
