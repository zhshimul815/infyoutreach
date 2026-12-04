import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui-bits";
import { AiTestButton } from "./ai-test-button";
import { APP_NAME } from "@/lib/config";
import { getDb, getSetting, q } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  changePasswordAction,
  confirmTotpAction,
  createApiKeyAction,
  createWebhookAction,
  deleteWebhookAction,
  disableTotpAction,
  inviteMemberAction,
  markAllNotificationsReadAction,
  revokeApiKeyAction,
  saveAiConfigAction,
  saveInstanceSettingsAction,
  startTotpAction,
  takeApiKeyFlash,
  wipeDataAction,
} from "./actions";

const WEBHOOK_EVENTS = ["reply.received", "link.won", "link.lost", "campaign.completed", "lead.bounced"];

export default async function SettingsPage() {
  const db = await getDb();
  const user = await getCurrentUser(db);
  const complianceFooter = await getSetting(db, "compliance_footer");
  const defaultDailyCap = (await getSetting(db, "default_daily_cap")) || "40";
  const discoveryUa = await getSetting(db, "discovery_user_agent");
  const members = await q<{ id: string; email: string; name: string; role: string; created_at: string }>(db, "SELECT id, email, name, role, created_at FROM users ORDER BY created_at");
  const invites = await q<{ id: string; email: string; role: string; token: string; accepted_at: string | null; expires_at: string }>(
    db,
    "SELECT * FROM team_invites ORDER BY created_at DESC LIMIT 10",
  );
  const apiKeys = await q<{ id: string; label: string; key_prefix: string; last_used_at: string | null; revoked: number; created_at: string }>(
    db,
    "SELECT * FROM api_keys ORDER BY created_at DESC",
  );
  const flash = user ? await takeApiKeyFlash(user.id) : "";
  const webhooks = await q<{ id: string; url: string; events: string; active: number }>(db, "SELECT * FROM webhook_subscriptions ORDER BY created_at DESC");
  const aiConfig = await q(db, "SELECT provider, model, base_url FROM ai_configs LIMIT 1").then(
    (r) => r[0] as { provider: string; model: string; base_url: string } | undefined,
  );
  const aiMode = await getSetting(db, "ai_classification_mode", "rules");
  const notifications = user
    ? await q<{ id: string; kind: string; title: string; body: string; read: number; created_at: string }>(
        db,
        "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
        user.id,
      )
    : [];
  const auditLog = await q<{ id: string; action: string; entity: string; detail: string; created_at: string }>(
    db,
    "SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 40",
  );
  const totpPending = user ? await getSetting(db, `totp_pending:${user.id}`) : "";
  const me = await q(db, "SELECT totp_secret FROM users WHERE id = ?", user?.id ?? "").then(
    (r) => r[0] as { totp_secret: string | null } | undefined,
  );
  const inputCls = "w-full rounded-md border bg-background px-2 py-2 text-sm";

  return (
    <div>
      <PageHeader title="Settings" description={`${APP_NAME} instance settings. Secrets are encrypted at rest and write-only — they are never displayed after saving.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Instance</CardTitle></CardHeader>
            <CardContent>
              <form action={saveInstanceSettingsAction} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="complianceFooter">Compliance footer (appended to every email)</Label>
                  <Textarea id="complianceFooter" name="complianceFooter" rows={2} defaultValue={complianceFooter} placeholder="Your Name, Street Address, City — required by CAN-SPAM/GDPR for commercial mail" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="defaultDailyCap">Default daily cap for new mailboxes</Label>
                    <Input id="defaultDailyCap" name="defaultDailyCap" type="number" defaultValue={defaultDailyCap} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="discoveryUserAgent">Prospecting user-agent</Label>
                    <Input id="discoveryUserAgent" name="discoveryUserAgent" defaultValue={discoveryUa} placeholder="infyOutreach prospecting (contact: you@example.com)" />
                  </div>
                </div>
                <Button type="submit" size="sm">Save instance settings</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Team</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-1.5 text-sm">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center gap-2">
                    <span className="flex-1">{m.name || m.email} <span className="text-muted-foreground">({m.email})</span></span>
                    <Badge variant="outline">{m.role}</Badge>
                  </li>
                ))}
              </ul>
              <form action={inviteMemberAction} className="flex gap-2 border-t pt-3">
                <Input name="email" type="email" required placeholder="teammate@example.com" className="flex-1" />
                <select name="role" className="rounded-md border bg-background px-2 py-2 text-sm" aria-label="Role">
                  <option value="member">member</option>
                  <option value="admin">admin</option>
                  <option value="reviewer">reviewer</option>
                </select>
                <Button type="submit" size="sm">Invite</Button>
              </form>
              {invites.filter((i) => !i.accepted_at).map((i) => (
                <p key={i.id} className="text-xs text-muted-foreground">
                  Pending: {i.email} ({i.role}) — share this link: <code className="rounded bg-muted px-1">/invite/{i.token}</code> (expires {new Date(i.expires_at).toLocaleDateString()})
                </p>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Security — your account</CardTitle></CardHeader>
            <CardContent className="space-y-5">
              <form action={changePasswordAction} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="currentPassword">Current password</Label>
                  <Input id="currentPassword" name="currentPassword" type="password" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="newPassword">New password (10+ characters)</Label>
                  <Input id="newPassword" name="newPassword" type="password" required />
                </div>
                <Button type="submit" size="sm" variant="outline">Change password</Button>
              </form>
              <div className="border-t pt-4">
                {me?.totp_secret ? (
                  <form action={disableTotpAction} className="flex items-center gap-3">
                    <p className="flex-1 text-sm">Two-factor authentication is <strong>on</strong> for your account.</p>
                    <Button type="submit" size="sm" variant="outline">Disable 2FA</Button>
                  </form>
                ) : totpPending ? (
                  <form action={confirmTotpAction} className="space-y-3">
                    <p className="text-sm">Add this secret to your authenticator app, then enter a code:</p>
                    <code className="block break-all rounded bg-muted px-2 py-1 text-xs">{totpPending}</code>
                    <p className="break-all text-xs text-muted-foreground">{`otpauth://totp/${encodeURIComponent(APP_NAME)}:${encodeURIComponent(user?.email ?? "")}?secret=${totpPending}&issuer=${encodeURIComponent(APP_NAME)}`}</p>
                    <div className="flex gap-2">
                      <Input name="code" placeholder="123456" className="w-32" required />
                      <Button type="submit" size="sm">Confirm 2FA</Button>
                    </div>
                  </form>
                ) : (
                  <form action={startTotpAction} className="flex items-center gap-3">
                    <p className="flex-1 text-sm">Two-factor authentication is off.</p>
                    <Button type="submit" size="sm" variant="outline">Enable 2FA</Button>
                  </form>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Notifications</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {notifications.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
              {notifications.map((n) => (
                <div key={n.id} className={`text-sm ${n.read ? "text-muted-foreground" : ""}`}>
                  <p className="font-medium">{n.title}</p>
                  <p>{n.body}</p>
                  <p className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p>
                </div>
              ))}
              <form action={markAllNotificationsReadAction}>
                <Button type="submit" size="sm" variant="ghost">Mark all read</Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">API keys</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {flash && (
                <p className="rounded-md bg-muted px-3 py-2 text-sm">
                  New key (shown once — copy it now): <code className="break-all font-mono text-xs">{flash}</code>
                </p>
              )}
              <ul className="space-y-1.5 text-sm">
                {apiKeys.map((k) => (
                  <li key={k.id} className="flex items-center gap-2">
                    <span className="flex-1">{k.label} <span className="text-muted-foreground">{k.key_prefix}…</span></span>
                    <span className="text-xs text-muted-foreground">{k.last_used_at ? `used ${new Date(k.last_used_at).toLocaleDateString()}` : "never used"}</span>
                    {k.revoked ? (
                      <span className="text-xs text-muted-foreground">revoked</span>
                    ) : (
                      <form action={revokeApiKeyAction.bind(null, k.id)}>
                        <Button type="submit" variant="ghost" size="sm">Revoke</Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
              <form action={createApiKeyAction} className="flex gap-2 border-t pt-3">
                <Input name="name" placeholder="Key name (e.g. Prospecting extension)" className="flex-1" />
                <Button type="submit" size="sm">Create key</Button>
              </form>
              <p className="text-xs text-muted-foreground">
                The browser extension and the REST API use these keys. Full reference in <code>docs/api.md</code>.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Outgoing webhooks</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <ul className="space-y-2 text-sm">
                {webhooks.map((w) => (
                  <li key={w.id} className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{w.url}</span>
                      <span className="text-xs text-muted-foreground">{JSON.parse(w.events).join(", ")}</span>
                    </span>
                    <form action={deleteWebhookAction.bind(null, w.id)}>
                      <Button type="submit" variant="ghost" size="sm">Delete</Button>
                    </form>
                  </li>
                ))}
              </ul>
              <form action={createWebhookAction} className="space-y-2 border-t pt-3">
                <Input name="url" type="url" required placeholder="https://your-server.example/hook" />
                <Input name="events" defaultValue={WEBHOOK_EVENTS.join(", ")} aria-label="Events (comma separated)" />
                <Button type="submit" size="sm">Add webhook</Button>
              </form>
              <p className="text-xs text-muted-foreground">Payloads are signed with HMAC-SHA256 in the X-InfyOutreach-Signature header.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">AI assistant — your own keys, no credits</CardTitle></CardHeader>
            <CardContent>
              <form action={saveAiConfigAction} className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Powers the Assistant, reply classification (optional) and draft personalisation. It runs entirely on
                  <strong> your own AI account</strong> — infyOutreach adds no credits, no metering and no markup.
                  The product is fully functional without it: rule-based classification and template drafts are the default and AI is plainly off until a key is added.
                </p>
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  Note: a ChatGPT Plus or Claude Pro <em>subscription login</em> cannot be used as an API by any third-party app — OpenAI and Anthropic require API keys.
                  So &ldquo;use your own ChatGPT/Claude&rdquo; means your API key, billed to your own account. Gemini has a cheap/free API tier. Local Ollama / LM Studio needs no key — choose Custom and set the base URL (e.g. http://localhost:11434/v1).
                </p>
                <select name="provider" className={inputCls} defaultValue={aiConfig?.provider ?? "openai"} aria-label="AI provider">
                  <option value="openai">OpenAI — your API key</option>
                  <option value="anthropic">Anthropic Claude — your API key</option>
                  <option value="gemini">Google Gemini — your API key</option>
                  <option value="openrouter">OpenRouter — your API key</option>
                  <option value="custom">Custom OpenAI-compatible — Groq / Together / Mistral / DeepSeek / xAI / Ollama / LM Studio</option>
                </select>
                <Input name="model" placeholder="Model — free text, e.g. gpt-4o, claude-sonnet-4-5, gemini-2.5-flash (blank = provider default)" defaultValue={aiConfig?.model ?? ""} />
                <Input name="baseUrl" placeholder="Custom base URL (only for Custom / self-hosted endpoints)" defaultValue={aiConfig?.base_url ?? ""} />
                <Input name="apiKey" type="password" placeholder={aiConfig ? "API key saved (encrypted, write-only) — leave blank to keep" : "API key (optional for local endpoints)"} />
                <select name="classificationMode" className={inputCls} defaultValue={aiMode} aria-label="Reply classification mode">
                  <option value="rules">Reply classification: rule-based (default)</option>
                  <option value="ai">Reply classification: AI when a key is configured (rules fallback)</option>
                </select>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm">Save AI config</Button>
                  <AiTestButton />
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Audit log</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-1.5 text-sm">
                {auditLog.map((a) => (
                  <li key={a.id} className="flex gap-2">
                    <span className="w-28 shrink-0 text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString()}</span>
                    <span className="font-medium">{a.action}</span>
                    <span className="truncate text-muted-foreground">{a.detail}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Your data</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Everything lives in your own D1 database. Export it any time, or wipe campaign data entirely.
              </p>
              <Button variant="outline" render={<Link href="/api/export" />}>Download full export (JSON)</Button>
              <form action={wipeDataAction} className="flex gap-2 border-t pt-4">
                <Input name="confirm" placeholder="Type WIPE to confirm" className="flex-1" />
                <Button type="submit" variant="destructive" size="sm">Wipe campaign data</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
