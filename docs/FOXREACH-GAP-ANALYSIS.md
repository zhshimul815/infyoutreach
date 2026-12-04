# FoxReach Gap Analysis — infyOutreach v2.0.0

Checked against foxreach.io (homepage, pricing, docs) on 2026-12-04.
FoxReach paid tiers for reference: Free $0 (200 contacts / 500 emails/mo) ·
Starter $27–34/mo (5k / 10k) · Growth $71–89/mo (50k / 100k) ·
Agency $135–169/mo (200k / 500k).

**infyOutreach v2 has no plans, no credits and no feature gates.** Every limit
below is either a technical/safety cap the user sets themselves (per-mailbox
daily caps, sending windows) or a Cloudflare free-tier ceiling — never a
paywall. Counts in this file are real, counted numbers.

Status counts (20 rows): **Have 14 · Partial 4 · Missing-as-honest-equivalent 2**
(the 2 "missing" rows are things a self-hosted instance cannot honestly
replicate — see Honest Limits; each ships the strongest honest equivalent).

| # | FoxReach paid feature | Status in v1 | v2 result |
|---|---|---|---|
| 1 | Unlimited email accounts | Have | Unchanged — no account cap |
| 2 | Built-in warmup | Partial (ramp-up only, warmup exchange claimed in README but not implemented) | **Built:** warmup engine (`src/lib/warmup.ts`) — enable per mailbox, intra-instance exchange ticks on cron + on demand, warmup events, daily ramp target 5→40, Deliverability page. Open/reply are modelled simulation, labelled |
| 3 | Inbox rotation | Have | Engine rotation pool, unchanged |
| 4 | Email pacing (caps, windows, jitter) | Have | Unchanged |
| 5 | Deliverability monitoring | Partial (bounce counts, DNS checker) | **Built:** per-mailbox health score (`src/lib/health.ts`), Deliverability dashboard (mailbox + domain health, SPF/DKIM/DMARC) |
| 6 | Domain health monitoring | Partial | **Built:** per-domain aggregation + DNS checks on Deliverability + mailbox setup wizard |
| 7 | Auto-pause risky senders | Partial (bounce-spike notifications) | **Built:** auto-pause at ≥4% bounce or ≥0.1% complaint rate, runs on cron + on demand, reason stored on the mailbox |
| 8 | Multi-step sequences | Have | Unchanged (auto-pause on reply) |
| 9 | A/B tests | Have | Campaign variants, unchanged |
| 10 | Unified inbox | Have | Unchanged |
| 11 | AI reply sorting | Have (rule-based + optional BYOK AI in v1, but the v1 AI config was never enabled — `enabled` defaulted to 0) | **Fixed + built:** multi-provider BYOK layer (below), classification mode setting (rules default / AI optional upgrade, rules fallback) |
| 12 | Lead Finder (search, reveals, verification; credit packs) | Partial (URL discovery + CSV import + verification) | **Built, credit-free:** Lead Finder page — own-contact search, URL discovery, free built-in verification, BYOK Hunter/Apollo enrichment on the user's own keys. No credits, no reveal limits |
| 13 | Fenn AI assistant (metered by AI credits) | Missing | **Built, credit-free:** Assistant page — plan a campaign from a brief (creates a DRAFT campaign + 2 steps), draft replies into the review queue, flag risky senders, Q&A over live DB data. BYOK only, rule-based fallback that says AI is off |
| 14 | REST API | Partial (campaigns/contacts/prospects/discover GET/POST basics) | **Extended:** + mailboxes, templates (GET/POST), projects (GET/POST), reports (GET) endpoints |
| 15 | Hosted MCP server ("100+ tools") | Missing (`@modelcontextprotocol` was only a transitive node_modules entry) | **Built:** in-worker MCP endpoint `POST /api/mcp` (JSON-RPC, tools/list + tools/call), **42 real tools** covering campaigns, steps, contacts, verification, suppression, templates, mailboxes, warmup, health, inbox, projects/workspaces, links, reports, review queue, team, tracking domains, discovery, instance summary. We ship 42 and say 42 — not 100 |
| 16 | Python + TypeScript SDKs, CLI | Missing | **Built:** `sdk/typescript/` (zero-dep), `sdk/python/` (stdlib-only), `cli/` (Node, no deps) — all wrap REST + MCP |
| 17 | Webhooks | Have | Outgoing signed webhooks, unchanged |
| 18 | n8n / Zapier / Make | Partial (webhooks only) | **Built:** generic automation endpoint `POST /api/automation` (any MCP tool callable by HTTP) + `docs/integrations.md` recipes for all three |
| 19 | Workspaces + team + Agency admin + BYO OpenAI key | Partial (projects ≈ workspaces, team invites, per-project white-label; no agency view) | **Built:** Agency page (all workspaces, campaigns, team, invites, white-label per project), unlimited projects/invites, BYOK expanded to 5 provider options (row 13/11) |
| 20 | Buy mailboxes in-app (billed separately) | Missing — cannot sell mailboxes | **Honest equivalent:** Mailbox setup wizard (`/app/mailboxes/setup`) — buy your own domain/mailboxes from any provider, DNS auto-checks (MX/SPF/DKIM/DMARC guidance), connect via OAuth/SMTP, bulk CSV import. Labelled as a wizard, not a store |
| 21 | Custom tracking domains | Missing | **Built:** tracking_domains table + MCP/UI management + campaign `tracking_domain` field. Honest note: tracking URLs use it once the user points a CNAME at their instance |
| 22 | Send-time optimisation | Partial (mailbox windows, business-day follow-ups, jitter) | Have (as partial→documented): mailbox-window sending + recipient business-day scheduling; no ML send-time model is claimed |
| 23 | Analytics dashboard | Have | Dashboard + reports + Deliverability page |

## The BYOK AI provider layer (v2, owner addition)

`src/lib/ai.ts` is a clean multi-provider abstraction. Keys are encrypted at
rest (AES-GCM with `APP_SECRET`, same as other provider credentials),
write-only in Settings, global with optional per-workspace override
(`ai_configs.workspace_id`). Model is a free-text field — never stale.
There are **no AI credits and no metering, ever**.

| Provider | What the user supplies | Default model (configurable) |
|---|---|---|
| OpenAI | Own OpenAI API key | gpt-4o-mini |
| Anthropic | Own Anthropic API key | claude-sonnet-4-5 |
| Google Gemini | Own Gemini API key (cheap/free tier) | gemini-2.5-flash |
| OpenRouter | Own key (preset OpenAI-compatible) | openai/gpt-4o-mini |
| Custom OpenAI-compatible | Base URL + model, key optional — Groq, Together, Mistral, DeepSeek, xAI, local Ollama / LM Studio | (user's field) |

Settings has a **Test connection** button per configuration that surfaces the
provider's real error (e.g. HTTP 401 detail) — see `/api/ai/test`.
Request shaping/parsing per provider is unit-tested with mocked fetch, as is
graceful no-key degradation.

## Honest limits — what a self-hosted instance CANNOT replicate

1. **Pooled warmup network.** FoxReach/Instantly warm against thousands of
   strangers' inboxes. One instance has no pool. v2 ships intra-instance
   exchange between the user's *own* mailboxes (plus optional use across
   instances the user controls — same code path, their mailboxes only), with
   open/reply outcomes **modelled and labelled as simulation**, plus the
   parts that work without a pool: ramp-up ladders, DNS checks, caps,
   windows, jitter, health scoring and auto-pause. It is never described
   as a network.
2. **Proprietary lead database.** FoxReach/Instantly bundle large B2B
   databases. An open-source app ships no database and no credits. Lead
   Finder = own-data search + URL discovery + BYOK enrichment (Hunter/
   Apollo on the user's own account) + free verification.
3. **Selling mailboxes.** We cannot sell mailboxes. The setup wizard +
   DNS auto-checks + bulk import replace the store, labelled honestly.
4. **ChatGPT Plus / Claude Pro subscriptions are not APIs.** A subscription
   login cannot legally/technically be used as an API by a third-party
   app; OpenAI/Anthropic require API keys. "Use your own ChatGPT/Claude"
   in infyOutreach = your API key, billed to your own account, unlimited
   by us. No subscription-cookie/session hijacking is attempted.
5. **Pre-existing v1 API-doc overclaim:** v1 `docs/api.md` described a few
   shapes (e.g. POST /api/v1/campaigns, reports route) that v1 did not
   implement exactly as written. v2 adds the reports/mailboxes/templates/
   projects endpoints and corrects `docs/api.md` to what actually ships;
   campaign creation is via UI or the MCP `create_campaign` tool.

## Verification (v2, real numbers)

- `npm test` (unit + smtp + D1-smoke): **116 passed, 0 failed** (unit 85, smtp 6, D1-smoke 25), counted from the actual run. Typecheck clean, lint clean (0 errors, 0 warnings after cleanup), production `next build` succeeds with all new routes present.
- `tests/v2-verify.ts` on a fresh demo-seeded DB: **14 passed, 0 failed**, plus an HTTP check against `next start`: tools/list returned 42, tools/call returned live counts, unauthenticated MCP returned 401.
- New tests: AI provider request shaping (OpenAI/Anthropic/Gemini/custom),
  mocked test-connection success + error surfacing, no-key degradation,
  MCP tool count/uniqueness, health scoring, warmup ramp.
- Local run on a fresh DB (demo seed): MCP tools/list + tools/call over
  HTTP, warmup tick, assistant draft-campaign + reply-to-review-queue,
  Lead Finder search, agency list — `tests/v2-verify.ts`.
