# infyOutreach

**Free, open-source, self-hosted cold outreach — with backlink outreach as a first-class vertical.**

infyOutreach is the self-hosted alternative to Pitchbox, BuzzStream, Instantly and Smartlead. You deploy it once to your own Cloudflare account, connect your own mailboxes and email providers, and run outreach without paying a per-seat subscription or handing your lead lists to a SaaS.

- **License:** MIT — free forever, no pricing tiers, no feature gates.
- **Hosting:** Your Cloudflare account. No VPS, no Docker, no always-on server to babysit.
- **Data:** Your leads, credentials, conversations and reports live in your D1 database and R2 bucket. Nobody else's.
- **No telemetry. No phone-home.** infyOutreach makes no external calls except to the email providers and enrichment APIs *you* configure. There is no analytics beacon, no usage reporting, and no update check that sends your data anywhere. You can verify this in the source.

> **A note on the name:** `infyOutreach` follows the infySite brand pattern (lowercase "infy" + a capitalised word). The display name is a single config value in the codebase — if you fork it and want to rebrand, change that one value and the UI, emails and reports follow.

---

## Who it is for

- Solo bloggers and indie site owners doing broken-link, resource-page and guest-post outreach.
- Freelance SEOs and small agencies who need client-ready reports without a $210/mo Pitchbox seat.
- Freelancers and small studios doing cold outreach for client acquisition.
- Anyone who refuses to hand lead lists and mailbox credentials to a third-party SaaS.

## Features

### Projects and CRM

- **Projects** — organise work per site or client, each with its own contacts, campaigns, links and reports.
- **Contacts / CRM** — full contact history per person: every email sent, reply received, campaign they were in, and outcome.
- **CSV import wizard** — map columns, preview rows, fix errors before anything is saved. Built for exports from Ahrefs, Semrush, Hunter, Apollo and spreadsheets.
- **Dedupe** — duplicates are detected on import (by email, and by email + domain) and merged, not silently doubled.
- **Suppression lists** — global and per-project suppression. Suppressed addresses are never emailed, even if re-imported.
- **Duplicate-outreach guard** — infyOutreach warns you before you pitch a contact or domain that was already contacted in another campaign, so two campaigns never hit the same person twice by accident.
- **Built-in email verification** — syntax, MX and SMTP-level checks before you send, so dead addresses are caught before they hurt your bounce rate.

### Campaigns

- **Campaign builder with 12 campaign types:** broken-link, resource-page, guest-post, link-insertion, digital-PR, podcast, directory, client-outreach, partnership, sales, recruiting, and custom. Each type carries the fields that matter for it (target page, broken URL, replacement page, anchor text, pitch idea, and so on). See `docs/playbooks.md`.
- **Built-in template packs** — a starting template set for every campaign type. Plain, editable, no hype copy.
- **Variables** — `{{first_name}}`, `{{website}}`, `{{target_page}}` and any custom field from your import, with fallbacks for missing values.
- **Spintax** — `{Hi|Hello|Hey}` style variation, resolved per recipient.
- **A/B variants** — split a step across two subject/body variants and compare reply rates.
- **One-by-one Review Queue** — the default workflow. Templates draft every email; a human approves, edits or skips each one, then sends selected, one-by-one, or all. This is how careful outreach actually works, and it is the workflow infyOutreach is built around.
- **Multi-step sequences** — follow-ups send in the same thread, on your schedule, and **pause automatically when a lead replies**, bounces, or unsubscribes.

### Sending engine and safety rails

Sending is queue-based only — no email is ever sent inside a web request. Every send goes through the queue consumer, which enforces:

- **Per-mailbox caps** — daily and hourly limits per mailbox.
- **Per-domain cap** — a daily limit per recipient domain (default 1/day for backlink campaigns), so you never blast one site.
- **Sending windows and timezone** — send only inside the hours you set.
- **Randomised jitter** — sends are spaced with natural variation, not machine-gun timing.
- **Ramp-up schedules** — new mailboxes start low and climb on a ladder you control (see Honest Limits below).
- **Mailbox rotation** — spread a campaign across multiple mailboxes.
- **Idempotency** — every send job carries a deterministic key (campaign × lead × step); a retried job can never double-send.
- **Dead-letter queue** — hard failures land in `infyoutreach-dlq` and surface in the delivery report instead of disappearing.

### Delivery report and dead leads

- Per-campaign delivery report: sent, delivered, bounced (hard/soft), complained, unsubscribed, failed.
- **Dead-lead workflow** — for every bounced or failed lead: edit the address and retry, replace the contact, or drop the lead. Nothing is silently lost.

### Unified inbox

- Every reply from every mailbox and provider in one inbox.
- **Rule-based reply classification** — interested, not interested, out of office, unsubscribe, bounce, auto-reply and needs-review, using transparent rules you can inspect and adjust. No black-box AI label you cannot audit.
- Replying pauses that lead's sequence automatically. Snooze, assign and mark outcomes from the inbox.

### Backlink pipeline

- Outcome pipeline built for link building: replied → agreed → published → **link verified live**.
- **Automatic link verification** — when a lead says the link is up, infyOutreach fetches the page and checks the link, target URL and anchor actually exist.
- **Link monitoring** — live links are re-checked on a schedule. If a link is removed or changed, you get a `link.lost` event and a notification.

### Reports, API and integrations

- **White-label client reports** — PDF and CSV reports (sent, replies, links won, live links, anchors) with your name/logo, plus **share links** so a client can view a report without a dashboard login.
- **REST API** — Bearer-token API keys created in Settings. See `docs/api.md`.
- **Webhooks** — signed outgoing events (`reply.received`, `email.bounced`, `link.won`, `link.lost`, `campaign.finished`) with an HMAC signature in the `X-InfyOutreach-Signature` header.
- **Notifications** — in-app and email alerts for replies, bounces, mailbox health problems and lost links.
- **PWA** — installable, works from your phone for review-queue and inbox work.
- **Browser prospecting extension** — in `extension/`, for capturing prospects while you browse.

### v2.0.0 — everything the paid tools charge for, free (FoxReach parity)

Full table: `docs/FOXREACH-GAP-ANALYSIS.md`. **No plans, no credits, no feature gates.**

- **Assistant (Fenn-equivalent, credit-free)** — plain-language campaign planning that creates a *draft* campaign for review, reply drafts that land in the Review Queue (nothing auto-sends), risky-sender flags, and answers from your live data. Runs on **your own AI keys** (next bullet); without a key it degrades to transparent rule-based plans/drafts and says AI is off.
- **BYOK AI, 5 ways** — OpenAI, Anthropic Claude, Google Gemini, OpenRouter, or *any* OpenAI-compatible endpoint (Groq, Together, Mistral, DeepSeek, xAI, local Ollama / LM Studio — key optional for local). Model is a free-text field; keys are encrypted at rest and write-only; Settings has a test-connection button. Optional AI reply classification (rules stay the default and the fallback). **Honest note:** a ChatGPT Plus / Claude Pro *subscription login* cannot be used as an API by any third-party app — providers require API keys, so "your own ChatGPT/Claude" means your API key, billed to your account, unlimited by us.
- **MCP server, in-worker** — `POST /api/mcp` with **42 real tools** (campaigns, contacts, templates, mailboxes, warmup, health, inbox, projects, links, reports, review queue, tracking domains, discovery) for Claude/Cursor/any MCP client, using your instance API key.
- **Warmup + deliverability** — per-mailbox warmup enablement with intra-instance exchange ticks, health scores, a Deliverability dashboard (mailbox + domain health, SPF/DKIM/DMARC), and auto-pause of risky senders at ≥4% bounce / ≥0.1% complaints. See Honest Limits for what warmup here does and does not mean.
- **Lead Finder, credit-free** — search your own contacts, discover prospects from URLs, verify emails free, and enrich with *your own* Hunter/Apollo key. No credits, no reveal limits.
- **Agency mode** — unlimited workspaces (projects), unlimited team invites, per-project white-label branding, and an Agency admin view.
- **SDKs + CLI** — TypeScript (`sdk/typescript/`, zero deps), Python (`sdk/python/`, stdlib only), and a CLI (`cli/`) over the REST API + MCP.
- **Automation** — generic `/api/automation` endpoint so n8n / Zapier / Make can call any tool by HTTP. See `docs/integrations.md`.
- **Custom tracking domains** — register a tracking host, point its CNAME at your instance, and set it per campaign.
- **Mailbox setup wizard** — we cannot sell mailboxes; the wizard walks you through provisioning your own (Google Workspace / Microsoft 365 / Zoho / SMTP) with DNS auto-checks instead.

## Sending providers (8)

All sending uses **your own accounts and keys**. infyOutreach ships no shared sending infrastructure.

| Provider | How it sends | Notes |
|---|---|---|
| Gmail | Google OAuth + Gmail API | Recommended for outreach. See `docs/providers/gmail.md`. |
| Outlook | Microsoft Graph | Recommended for outreach. See `docs/providers/outlook.md`. |
| Custom SMTP/IMAP | Your SMTP server + IMAP polling | Works with any mailbox host. See `docs/providers/smtp-imap.md`. |
| Resend | REST API | Your Resend account and key. **Terms warning below.** |
| Amazon SES | API (SigV4) + SNS events, SMTP mode also supported | Your AWS account. **Terms warning below.** |
| Brevo | Transactional API / SMTP relay | Your Brevo account. **Terms warning below.** |
| MailerSend | REST API / SMTP | Your MailerSend account. **Terms warning below.** (MailerLite itself has no single-send/SMTP API — MailerSend is its transactional product.) |
| Cloudflare Email Sending | `send_email` binding | Native to the stack. See `docs/providers/cloudflare-email.md`. |

Setup guide for each provider: `docs/providers/`.

## ⚠️ Provider terms warning — read this before you send

**Resend, Amazon SES, Brevo and MailerSend prohibit unsolicited cold outreach in their terms of service.** Using those providers for cold email can get your account warned, throttled or terminated — and that risk is **yours**, not infyOutreach's. infyOutreach shows this warning in-app when you connect one of these providers for a cold campaign.

**Mailbox providers are the recommended outreach route:** Gmail, Outlook/Microsoft 365, and custom SMTP mailboxes on domains you control, warmed up gradually and kept within sensible caps. Transactional API providers are a good fit for opted-in mail (client notifications, follow-ups with existing contacts) — not for first-touch cold pitches.

Whichever route you use, you are responsible for complying with CAN-SPAM, GDPR/PECR and your recipients' local rules. See `docs/deliverability.md`.

## Honest limits

Two things the paid tools advertise that a single self-hosted instance **cannot** honestly replicate. We will not fake them:

### No pooled warmup network

Instantly and Smartlead warm mailboxes against a pool of thousands of other customers' mailboxes. One self-hosted instance has no pool, so infyOutreach does not pretend to have one. What v2 ships instead:

- **Intra-instance warmup exchange** — warmup ticks between mailboxes *on your own instance* (enable per mailbox in Deliverability), with a 5→40/day ramp target. Open/reply outcomes in the warmup log are **modelled simulation, labelled as such** — not real engagement from strangers.
- Per-mailbox **ramp-up ladders**, **health scores**, and **auto-pause** when bounce/complaint rates cross thresholds.
- **SPF/DKIM/DMARC verification** with a DNS checker in the mailbox setup wizard.
- **Spam-score checks** on templates, sending windows, jitter and caps so new mailboxes behave like a human, not a bot.

### No built-in lead database

Pitchbox and Instantly buy prospect data. infyOutreach ships no database and no data credits. The v2 **Lead Finder** is the honest equivalent:

- Search your own contacts, import CSVs from Ahrefs, Semrush, Hunter, Apollo or your own research, and capture prospects with the browser extension.
- Discover prospects from URLs with the built-in discovery engine, and verify emails free (syntax / disposable / MX checks).
- **BYOK enrichment:** bring your own Hunter/Apollo API key and infyOutreach enriches through *your* account — no credits or reveal limits are imposed by infyOutreach.

Your list stays yours, and you are not paying rent on someone else's data.

## Architecture

- **Next.js** (App Router, TypeScript) deployed as a single **Cloudflare Worker** via OpenNext.
- **D1** — all relational data (projects, contacts, campaigns, messages, links).
- **Queues** — send, follow-up, link-check and inbox-poll queues, plus a dead-letter queue.
- **Cron Triggers** — follow-up scheduling, inbox polling, link-monitoring sweeps, mailbox health checks.
- **R2** — CSV imports/exports, attachments and generated reports.
- **KV** — sessions, rate-limit counters, provider config cache.
- **Durable Objects** — per-mailbox send lock and daily counter, and per-domain throttle locks, so two workers can never double-send from one mailbox.
- **Security** — provider credentials and API keys are encrypted at rest (AES-GCM); the encryption key lives only in a Worker secret, never in D1. Secrets are write-only in the UI. OAuth uses state + PKCE. Webhook signatures are verified per provider.

### Free-tier capacity

Cloudflare's free tier is enough for a solo user: Workers free allows 100k requests/day, D1 free 5M rows read / 100k written per day, and Queues free ~10k operations/day. Sending 50 emails/day with follow-ups, inbox polling and link checks uses a small fraction of that. The dashboard shows free-tier meters and warns before you approach a limit. Workers Paid ($5/mo) removes the ceiling — `docs/install.md` explains when it is worth it.

## Deploy to Cloudflare

Full walkthrough: **`docs/install.md`**. The short version:

```bash
# 1. Create the resources (names must match wrangler.toml)
npx wrangler d1 create infyoutreach-db
npx wrangler r2 bucket create infyoutreach-files
npx wrangler queues create infyoutreach-send
npx wrangler queues create infyoutreach-followup
npx wrangler queues create infyoutreach-links
npx wrangler queues create infyoutreach-inbox
npx wrangler queues create infyoutreach-dlq

# 2. Put the returned database_id into wrangler.toml

# 3. Set the two required secrets
npx wrangler secret put APP_SECRET
npx wrangler secret put SETUP_TOKEN

# 4. Apply migrations and deploy
npm run deploy
```

Then open your Worker URL, enter the `SETUP_TOKEN` you set, and the setup wizard walks you through creating the owner account and connecting your first mailbox.

## Local development

```bash
npm install
npm run dev
```

Copy `.env.example` (or your local Wrangler vars) as directed in `docs/install.md` for local secrets. Run `npm run typecheck`, `npm run lint` and `npm test` before opening a PR — CI runs the same checks.

## Documentation

| Doc | What it covers |
|---|---|
| `docs/install.md` | Full deployment walkthrough, secrets, first run, Workers Paid note |
| `docs/providers/` | One setup guide per sending provider, incl. DNS and webhooks |
| `docs/deliverability.md` | Caps, ramp-up, secondary domains, SPF/DKIM/DMARC, list hygiene, compliance basics |
| `docs/playbooks.md` | A playbook for each of the 12 campaign types |
| `docs/api.md` | REST API and outgoing webhooks |
| `docs/faq.md` | Common questions, answered plainly |
| `docs/upgrade.md` | Back up, migrate, redeploy |

## Contributing and security

- Contributions welcome — see `CONTRIBUTING.md` and `CODE_OF_CONDUCT.md`.
- Found a vulnerability? **Do not open a public issue.** See `SECURITY.md`.
- Changes are recorded in `CHANGELOG.md`.

## License

MIT — see `LICENSE`. Copyright (c) 2026 infyOutreach contributors.
