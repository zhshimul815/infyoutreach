"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui-bits";
import { API_PROVIDER_TERMS_WARNING } from "@/lib/config";
import { createCampaignAction, type StepInput } from "../actions";
import { Plus, Trash2 } from "lucide-react";

interface TypeInfo {
  id: string;
  label: string;
  family: string;
  description: string;
  pipeline: string[];
}
interface PackItem {
  campaignType: string;
  name: string;
  subject: string;
  body: string;
  isFollowUp: boolean;
}

interface StepState extends StepInput {
  variants: Array<{ label: string; subject: string; body: string }>;
}

const EMPTY_STEP: StepState = {
  kind: "email",
  subject: "",
  body: "",
  delayBusinessDays: 0,
  condition: "no-reply",
  variants: [],
};

export function CampaignBuilder(props: {
  types: TypeInfo[];
  pack: PackItem[];
  projects: Array<{ id: string; name: string }>;
  lists: Array<{ id: string; name: string }>;
  assets: Array<{ id: string; title: string; url: string; project_id: string }>;
  mailboxes: Array<{ id: string; label: string; email: string; kind: string; provider_kind: string | null }>;
  defaultProject: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState("broken-link");
  const [projectId, setProjectId] = useState(props.defaultProject);
  const [listId, setListId] = useState("");
  const [assetId, setAssetId] = useState("");
  const [mailboxIds, setMailboxIds] = useState<string[]>([]);
  const [trackOpens, setTrackOpens] = useState(false);
  const [trackClicks, setTrackClicks] = useState(false);
  const [steps, setSteps] = useState<StepState[]>([{ ...EMPTY_STEP }]);

  const typeInfo = props.types.find((t) => t.id === type);
  const packForType = useMemo(
    () => props.pack.filter((p) => p.campaignType === type || (p.isFollowUp && p.campaignType === "custom")),
    [props.pack, type],
  );
  const usesApiProvider = props.mailboxes.some(
    (m) => mailboxIds.includes(m.id) && (m.kind === "provider"),
  );

  function loadPack(index: number, packName: string) {
    const item = props.pack.find((p) => p.name === packName);
    if (!item) return;
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, subject: item.subject, body: item.body } : s)));
  }

  function updateStep(index: number, patch: Partial<StepState>) {
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function submit() {
    if (!name.trim()) return setError("Give the campaign a name.");
    if (mailboxIds.length === 0) return setError("Select at least one mailbox to send from.");
    if (steps.length === 0 || steps.some((s) => s.kind === "email" && (!s.subject.trim() || !s.body.trim()))) {
      return setError("Every email step needs a subject and a body — or load one from the template pack.");
    }
    setError("");
    startTransition(async () => {
      try {
        const { id } = await createCampaignAction({
          name,
          type,
          projectId: projectId || undefined,
          listId: listId || undefined,
          assetId: assetId || undefined,
          mailboxIds,
          trackOpens,
          trackClicks,
          steps,
        });
        router.push(`/app/campaigns/${id}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not create the campaign");
      }
    });
  }

  const selectCls = "w-full rounded-md border bg-background px-2 py-2 text-sm";

  return (
    <div>
      <PageHeader title="New campaign" description="Pick a type, attach a list, write the sequence. Leads land in the Review Queue first — nothing sends without approval." />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Setup</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="cname">Campaign name</Label>
                <Input id="cname" value={name} onChange={(e) => setName(e.target.value)} placeholder="November broken-link sprint" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ctype">Campaign type</Label>
                <select id="ctype" className={selectCls} value={type} onChange={(e) => setType(e.target.value)}>
                  {props.types.map((t) => (
                    <option key={t.id} value={t.id}>{t.label} ({t.family})</option>
                  ))}
                </select>
                {typeInfo && <p className="text-xs text-muted-foreground">{typeInfo.description}</p>}
                {typeInfo && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {typeInfo.pipeline.map((stage) => (
                      <Badge key={stage} variant="outline">{stage}</Badge>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cproject">Project</Label>
                <select id="cproject" className={selectCls} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">No project</option>
                  {props.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="clist">Lead list</Label>
                <select id="clist" className={selectCls} value={listId} onChange={(e) => setListId(e.target.value)}>
                  <option value="">Add leads later</option>
                  {props.lists.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="casset">Your page (asset) to pitch</Label>
                <select id="casset" className={selectCls} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                  <option value="">None</option>
                  {props.assets
                    .filter((a) => !projectId || a.project_id === projectId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>{a.title || a.url}</option>
                    ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label>Send from (rotation pool)</Label>
                {props.mailboxes.length === 0 && (
                  <p className="text-sm text-muted-foreground">No active mailboxes — add one under Mailboxes first.</p>
                )}
                {props.mailboxes.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={mailboxIds.includes(m.id)}
                      onCheckedChange={(v) => setMailboxIds(v ? [...mailboxIds, m.id] : mailboxIds.filter((x) => x !== m.id))}
                    />
                    <span className="flex-1">{m.label} <span className="text-muted-foreground">({m.email})</span></span>
                    <Badge variant="outline">{m.kind === "provider" ? m.provider_kind : m.kind}</Badge>
                  </label>
                ))}
                {usesApiProvider && (
                  <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                    {API_PROVIDER_TERMS_WARNING} Mailbox providers are the recommended route for cold outreach.
                    Reply detection for API-sent campaigns needs a connected reply mailbox set as reply-to.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={trackOpens} onCheckedChange={(v) => setTrackOpens(!!v)} />
                  Track opens (off by default — hurts deliverability on backlink campaigns)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={trackClicks} onCheckedChange={(v) => setTrackClicks(!!v)} />
                  Track clicks
                </label>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {steps.map((step, i) => (
            <Card key={i}>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="text-base">Step {i + 1}</CardTitle>
                <div className="flex items-center gap-2">
                  <select
                    className="rounded-md border bg-background px-2 py-1.5 text-sm"
                    value={step.kind}
                    onChange={(e) => updateStep(i, { kind: e.target.value as StepState["kind"] })}
                    aria-label="Step kind"
                  >
                    <option value="email">Email</option>
                    <option value="task">Task</option>
                  </select>
                  {steps.length > 1 && (
                    <Button variant="ghost" size="icon" onClick={() => setSteps(steps.filter((_, x) => x !== i))} aria-label="Remove step">
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {i > 0 && (
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <label className="flex items-center gap-2">
                      Wait
                      <Input
                        type="number"
                        min={0}
                        className="w-20"
                        value={step.delayBusinessDays}
                        onChange={(e) => updateStep(i, { delayBusinessDays: Number(e.target.value) })}
                      />
                      business days
                    </label>
                    <label className="flex items-center gap-2">
                      Send only if
                      <select
                        className="rounded-md border bg-background px-2 py-1.5"
                        value={step.condition}
                        onChange={(e) => updateStep(i, { condition: e.target.value })}
                      >
                        <option value="no-reply">no reply yet</option>
                        <option value="always">always</option>
                        <option value="opened">opened, no reply</option>
                      </select>
                    </label>
                  </div>
                )}
                {step.kind === "task" ? (
                  <div className="space-y-1.5">
                    <Label>Task label</Label>
                    <Input
                      value={step.taskLabel ?? ""}
                      onChange={(e) => updateStep(i, { taskLabel: e.target.value })}
                      placeholder="Post a helpful comment in their community"
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <Label className="shrink-0">Template pack</Label>
                      <select
                        className="flex-1 rounded-md border bg-background px-2 py-1.5 text-sm"
                        defaultValue=""
                        onChange={(e) => loadPack(i, e.target.value)}
                      >
                        <option value="">Load a built-in template…</option>
                        {packForType.map((p) => (
                          <option key={p.name} value={p.name}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Subject — {"{{variables}}"} and {"{spin|tax}"} supported</Label>
                      <Input value={step.subject} onChange={(e) => updateStep(i, { subject: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Body</Label>
                      <Textarea rows={9} value={step.body} onChange={(e) => updateStep(i, { body: e.target.value })} />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label>A/B variants</Label>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateStep(i, {
                              variants: [
                                ...step.variants,
                                { label: String.fromCharCode(66 + step.variants.length), subject: "", body: "" },
                              ],
                            })
                          }
                        >
                          <Plus className="mr-1 size-4" /> Add variant
                        </Button>
                      </div>
                      {step.variants.map((v, vi) => (
                        <div key={vi} className="space-y-2 rounded-md border p-3">
                          <p className="text-xs font-medium">Variant {v.label}</p>
                          <Input
                            placeholder="Variant subject"
                            value={v.subject}
                            onChange={(e) =>
                              updateStep(i, { variants: step.variants.map((x, xi) => (xi === vi ? { ...x, subject: e.target.value } : x)) })
                            }
                          />
                          <Textarea
                            rows={4}
                            placeholder="Variant body"
                            value={v.body}
                            onChange={(e) =>
                              updateStep(i, { variants: step.variants.map((x, xi) => (xi === vi ? { ...x, body: e.target.value } : x)) })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setSteps([...steps, { ...EMPTY_STEP, delayBusinessDays: 3 }])}>
              <Plus className="mr-1 size-4" /> Add step
            </Button>
            <span className="flex-1" />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button onClick={submit} disabled={pending}>
              {pending ? "Creating…" : "Create campaign"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Leads from the chosen list go to the Review Queue first. Contacts emailed in the last 30 days are skipped
            automatically by the cooldown guard.
          </p>
        </div>
      </div>
    </div>
  );
}
