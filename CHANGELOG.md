# Changelog

All notable changes to infyOutreach are recorded here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow Semantic Versioning.

## [2.0.0] — 2026-12-04

FoxReach-parity release: everything FoxReach's paid plans offer, open-source and free, with no plan limits, no credits and no feature gates. Full analysis: `docs/FOXREACH-GAP-ANALYSIS.md`.

### Added

- In-worker MCP server (`POST /api/mcp`, JSON-RPC tools/list + tools/call) with 42 real tools, plus a generic `/api/automation` endpoint for n8n / Zapier / Make and `docs/integrations.md`.
- Warmup engine: per-mailbox warmup enablement, intra-instance exchange ticks (cron + on demand), warmup events, ramp target — open/reply labelled as modelled simulation; no pooled network is claimed.
- Deliverability dashboard: per-mailbox health scores, per-domain health, SPF/DKIM/DMARC checks, auto-pause of risky senders (≥4% bounce / ≥0.1% complaints).
- Assistant page (Fenn-equivalent, credit-free): campaign planning that creates draft campaigns, reply drafts into the Review Queue, risky-sender flags, live-data Q&A — approval-first, nothing auto-sends.
- BYOK AI provider layer rewritten: OpenAI, Anthropic, Google Gemini, OpenRouter, and any OpenAI-compatible endpoint (incl. local Ollama/LM Studio, key optional), free-text model field, custom base URL, encrypted write-only keys, test-connection endpoint (`/api/ai/test`) with real provider errors, and an AI-vs-rules reply-classification mode setting. Fixed the v1 bug where saved AI configs were never enabled (`enabled` defaulted to 0).
- Lead Finder page: own-contact search, URL discovery, free verification, BYOK Hunter/Apollo enrichment — no credits or reveal limits.
- Agency mode page: all workspaces (projects), team and invites, per-project white-label branding.
- Mailbox setup wizard (honest replacement for a mailbox store) with DNS auto-checks.
- Custom tracking domains (table, UI, MCP tools, per-campaign field).
- REST API additions: `/api/v1/mailboxes`, `/api/v1/templates` (GET/POST), `/api/v1/projects` (GET/POST), `/api/v1/reports/[projectId]`.
- TypeScript SDK (`sdk/typescript/`), Python SDK (`sdk/python/`), CLI (`cli/`).
- Migration `0002_v2_foxreach_parity.sql` (additive only).

### Honest limits (unchanged principles, now documented in the gap analysis)

- No pooled warmup network, no proprietary lead database, no mailbox sales, and no use of ChatGPT Plus / Claude Pro subscription logins (providers require API keys) — strongest honest equivalents ship instead, labelled as such.

## [1.0.0] — 2026-11-29

Initial release.

### Added

- Projects with per-project contacts, campaigns, links and reports.
- Contacts CRM with full contact history, CSV import wizard (column mapping, preview, error fixing), dedupe on import, global and per-project suppression lists, and a duplicate-outreach guard across campaigns.
- Built-in email verification (syntax, MX and SMTP-level checks).
- Campaign builder with 12 campaign types (broken-link, resource-page, guest-post, link-insertion, digital-PR, podcast, directory, client-outreach, partnership, sales, recruiting, custom) and a built-in template pack per type.
- Variables with fallbacks, spintax, and A/B variants per sequence step.
- One-by-one Review Queue: approve, edit or skip each drafted email, then send selected, one-by-one, or all.
- Queue-based sending engine with per-mailbox daily/hourly caps, per-recipient-domain caps, sending windows, randomised jitter, ramp-up schedules, mailbox rotation, idempotent send jobs and a dead-letter queue.
- Multi-step sequences that send in-thread and pause automatically on reply, bounce or unsubscribe.
- Delivery report with a dead-lead workflow (edit-and-retry, replace contact, or drop).
- Unified inbox across all mailboxes and providers, with transparent rule-based reply classification (interested, not interested, out of office, unsubscribe, bounce, auto-reply, needs-review).
- Backlink pipeline (replied → agreed → published → link verified), automatic link verification against the live page, and scheduled link monitoring with lost-link alerts.
- White-label client reports in PDF and CSV, plus share links that need no dashboard login.
- 8 sending providers, all using the user's own accounts/keys: Gmail (OAuth + Gmail API), Outlook (Microsoft Graph), custom SMTP/IMAP, Resend, Amazon SES, Brevo, MailerSend, and Cloudflare Email Sending — with an in-app provider-terms warning on Resend, SES, Brevo and MailerSend for cold outreach.
- REST API with Bearer API keys, and signed outgoing webhooks (`reply.received`, `email.bounced`, `link.won`, `link.lost`, `campaign.finished`) using the `X-InfyOutreach-Signature` HMAC header.
- Notifications (in-app and email) for replies, bounces, mailbox health and lost links.
- Installable PWA, and a browser prospecting extension under `extension/`.
- One-click-style Cloudflare deployment: Next.js on Workers with D1, Queues, Cron, R2, KV and Durable Objects. No telemetry, no phone-home.
