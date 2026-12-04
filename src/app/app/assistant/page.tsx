import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/ui-bits";
import { getSetting, q } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getAiConfig } from "@/lib/ai";
import { liveDataSummary } from "@/lib/assistant";
import { askAction, draftReplyAction, planAction, riskyAction } from "./actions";
export default async function AssistantPage() {
  const { db, user } = await requireUser();
  const cfg = await getAiConfig(db);
  const summary = await liveDataSummary(db);
  const flashRaw = await getSetting(db, `assistant_flash:${user.id}`);
  let flash: { kind: string; text: string } | null = null; try { flash = flashRaw ? JSON.parse(flashRaw) : null; } catch { flash = null; }
  const threads = await q<{ id: string; subject: string }>(db, "SELECT id, subject FROM threads ORDER BY last_message_at DESC LIMIT 20");
  const projects = await q<{ id: string; name: string }>(db, "SELECT id, name FROM projects ORDER BY created_at DESC");
  return (<div><PageHeader title="Assistant" description="Plain-language help that plans campaigns, drafts replies for approval, flags risky senders and answers from your live data. Nothing ever auto-sends." />
    <Card className="mb-6"><CardContent className="py-4 text-sm">{cfg ? <>AI is <strong>on</strong> — provider: {cfg.provider}, model: {cfg.model}. It runs on your own key; there are no credits and no metering by infyOutreach.</> : <>AI is <strong>off</strong> — no BYOK key configured, so the assistant uses transparent rule-based plans and template drafts. Add your own OpenAI / Anthropic / Gemini / custom-endpoint key in Settings to upgrade. Nothing here is fake AI.</>}<p className="mt-2 text-muted-foreground">Live data: {summary.contacts} contacts · {summary.campaigns} campaigns · {summary.sent} sent · {summary.replies} replies ({summary.interestedReplies} interested) · {summary.pendingReview} in review queue</p></CardContent></Card>
    {flash ? <Card className="mb-6"><CardHeader><CardTitle className="text-base">{flash.kind}</CardTitle></CardHeader><CardContent><pre className="whitespace-pre-wrap text-sm">{flash.text}</pre></CardContent></Card> : null}
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardHeader><CardTitle className="text-base">Plan a campaign</CardTitle></CardHeader><CardContent><form action={planAction} className="space-y-3"><Textarea name="brief" required rows={3} placeholder="e.g. Pitch our SEO guide to UK travel blogs that link to broken resources pages" /><select name="projectId" className="w-full rounded-md border bg-background px-2 py-2 text-sm" aria-label="Project"><option value="">No project</option>{projects.map(pr => <option key={pr.id} value={pr.id}>{pr.name}</option>)}</select><Button type="submit" size="sm">Create draft campaign</Button><p className="text-xs text-muted-foreground">Creates a DRAFT campaign with 2 steps — review and edit it before anything sends.</p></form></CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Ask about your data</CardTitle></CardHeader><CardContent><form action={askAction} className="space-y-3"><Input name="question" required placeholder="How many replies did we get?" /><Button type="submit" size="sm">Ask</Button></form><form action={riskyAction} className="mt-4 border-t pt-4"><Button type="submit" size="sm" variant="outline">Flag risky senders</Button></form></CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Draft a reply (to review queue)</CardTitle></CardHeader><CardContent><form action={draftReplyAction} className="space-y-3"><select name="threadId" className="w-full rounded-md border bg-background px-2 py-2 text-sm" aria-label="Thread">{threads.map(t => <option key={t.id} value={t.id}>{t.subject || "(no subject)"}</option>)}</select><Input name="instruction" placeholder="Optional instruction, e.g. be brief, offer Tuesday" /><Button type="submit" size="sm">Draft into review queue</Button></form></CardContent></Card>
    </div></div>);
}
