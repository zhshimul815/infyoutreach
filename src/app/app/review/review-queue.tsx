"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui-bits";
import {
  aiDraftPersonalisationAction,
  reviewApproveAction,
  reviewApproveAllAction,
  reviewEditAction,
  reviewSendNowAction,
  reviewSkipAction,
} from "../campaigns/actions";
import { Check, Send, SkipForward, Sparkles } from "lucide-react";

export interface ReviewItem {
  leadId: string;
  campaignId: string;
  campaignName: string;
  email: string;
  name: string;
  website: string;
  subject: string;
  body: string;
  custom: Record<string, unknown>;
  spam: { score: number; warnings: string[] };
  missingVars: string[];
}

export function ReviewQueue({
  items: initial,
  campaigns,
  activeCampaign,
}: {
  items: ReviewItem[];
  campaigns: Array<{ id: string; name: string }>;
  activeCampaign: string;
}) {
  const [items, setItems] = useState(initial);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ subject: string; body: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  const current = items[index] as ReviewItem | undefined;
  const subjectRef = useRef<HTMLInputElement>(null);

  const removeItem = useCallback(
    (leadId: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.leadId !== leadId);
        return next;
      });
      setIndex((i) => Math.max(0, Math.min(i, items.length - 2)));
      setEditing(null);
    },
    [items.length],
  );

  const approve = useCallback(
    (leadId: string) => {
      startTransition(async () => {
        await reviewApproveAction(leadId);
        removeItem(leadId);
        setNotice("Approved and queued.");
      });
    },
    [removeItem],
  );

  const skip = useCallback(
    (leadId: string) => {
      startTransition(async () => {
        await reviewSkipAction(leadId);
        removeItem(leadId);
      });
    },
    [removeItem],
  );

  const sendNow = useCallback(
    (leadId: string) => {
      startTransition(async () => {
        await reviewSendNowAction(leadId);
        removeItem(leadId);
        setNotice("Sent (or queued if a safety rail held it).");
      });
    },
    [removeItem],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return;
      if (!current) return;
      if (e.key === "j") setIndex((i) => Math.min(i + 1, items.length - 1));
      else if (e.key === "k") setIndex((i) => Math.max(i - 1, 0));
      else if (e.key === "a") approve(current.leadId);
      else if (e.key === "s") skip(current.leadId);
      else if (e.key === "e") {
        setEditing({ subject: current.subject, body: current.body });
        setTimeout(() => subjectRef.current?.focus(), 50);
      } else if (e.key === "x") {
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(current.leadId)) next.delete(current.leadId);
          else next.add(current.leadId);
          return next;
        });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, items.length, approve, skip]);

  const campaignGroups = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const i of items) {
      const g = map.get(i.campaignId) ?? { name: i.campaignName, count: 0 };
      g.count++;
      map.set(i.campaignId, g);
    }
    return [...map.entries()];
  }, [items]);

  return (
    <div>
      <PageHeader
        title="Review Queue"
        description="Nothing sends without your eyes on it. Shortcuts: j/k move · a approve · e edit · s skip · x select."
      >
        <div className="flex flex-wrap gap-1.5">
          <Button variant={!activeCampaign ? "secondary" : "ghost"} size="sm" render={<Link href="/app/review" />}>All campaigns</Button>
          {campaigns.map((c) => (
            <Button key={c.id} variant={activeCampaign === c.id ? "secondary" : "ghost"} size="sm" render={<Link href={`/app/review?campaign=${c.id}`} />}>
              {c.name}
            </Button>
          ))}
        </div>
      </PageHeader>

      {notice && <p className="mb-3 rounded-md bg-muted px-3 py-2 text-sm">{notice}</p>}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{items.length} waiting for review</span>
        <span className="flex-1" />
        {selected.size > 0 && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                for (const id of selected) await reviewApproveAction(id);
                setItems((prev) => prev.filter((i) => !selected.has(i.leadId)));
                setSelected(new Set());
                setNotice(`${selected.size} approved and queued.`);
              })
            }
          >
            <Check className="mr-1 size-4" /> Send selected ({selected.size})
          </Button>
        )}
        {campaignGroups.map(([cid, g]) => (
          <Button
            key={cid}
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await reviewApproveAllAction(cid);
                setItems((prev) => prev.filter((i) => i.campaignId !== cid));
                setNotice(`All of “${g.name}” approved and queued.`);
              })
            }
          >
            Send all in {g.name} ({g.count})
          </Button>
        ))}
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            The queue is clear. New leads from campaigns land here for review before anything sends.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <Card className="max-h-[70vh] overflow-auto">
            <CardContent className="space-y-1 pt-4">
              {items.map((item, i) => (
                <button
                  key={item.leadId}
                  onClick={() => setIndex(i)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${i === index ? "bg-muted" : "hover:bg-muted/60"}`}
                >
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(item.leadId)) next.delete(item.leadId);
                        else next.add(item.leadId);
                        return next;
                      });
                    }}
                  >
                    <Checkbox checked={selected.has(item.leadId)} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.email}</span>
                    <span className="block truncate text-xs text-muted-foreground">{item.campaignName}</span>
                  </span>
                  {item.spam.score > 0 && <Badge variant="destructive">{item.spam.score}</Badge>}
                </button>
              ))}
            </CardContent>
          </Card>

          {current && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {current.name || current.email} <span className="font-normal text-muted-foreground">· {current.website}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {Object.keys(current.custom).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(current.custom).map(([k, v]) => (
                      <Badge key={k} variant="outline">{k}: {String(v).slice(0, 60)}</Badge>
                    ))}
                  </div>
                )}
                {current.missingVars.length > 0 && (
                  <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    Missing variables: {current.missingVars.join(", ")} — fill them in or the send will bounce back here.
                  </p>
                )}
                {current.spam.warnings.length > 0 && (
                  <p className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                    Spam check ({current.spam.score}/10): {current.spam.warnings.join(" ")}
                  </p>
                )}
                {editing ? (
                  <div className="space-y-3">
                    <Input ref={subjectRef} value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} aria-label="Subject" />
                    <Textarea rows={12} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} aria-label="Body" />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            await reviewEditAction(current.leadId, editing.subject, editing.body);
                            setItems((prev) => prev.map((i) => (i.leadId === current.leadId ? { ...i, subject: editing.subject, body: editing.body } : i)));
                            setEditing(null);
                          })
                        }
                      >
                        Save personalisation
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <p className="mb-2 text-sm font-semibold">{current.subject}</p>
                    <pre className="whitespace-pre-wrap rounded-md bg-muted/50 p-3 font-sans text-sm">{current.body}</pre>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  <Button size="sm" disabled={pending} onClick={() => approve(current.leadId)}>
                    <Check className="mr-1 size-4" /> Approve & queue (a)
                  </Button>
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => sendNow(current.leadId)}>
                    <Send className="mr-1 size-4" /> Send this one now
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditing({ subject: current.subject, body: current.body })}>
                    Edit (e)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const draft = await aiDraftPersonalisationAction(current.leadId);
                        if (draft) {
                          setItems((prev) => prev.map((i) => (i.leadId === current.leadId ? { ...i, body: draft.body } : i)));
                          setNotice("AI draft applied (your BYOK key). Review it before approving.");
                        } else {
                          setNotice("No AI configured — add a key under Settings → AI to enable drafting.");
                        }
                      })
                    }
                  >
                    <Sparkles className="mr-1 size-4" /> AI draft
                  </Button>
                  <span className="flex-1" />
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => skip(current.leadId)}>
                    <SkipForward className="mr-1 size-4" /> Skip (s)
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
