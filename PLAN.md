# infyOutreach — Complete Project Plan

> Name decided 2026-11-29 by the owner: **infyOutreach** (InfySite brand pattern — lowercase "infy" + capitalised word; package/repo name `infyoutreach`). All branding goes through a single config value (APP_NAME) so a future rename stays a one-line change.

**One-line definition:** A free, open-source (MIT), self-hosted cold outreach platform — with backlink outreach as its first-class vertical — that anyone can deploy in one click to their own Cloudflare account, send from their own mailboxes and email providers, and own their leads, campaigns and data outright. The self-hosted alternative to Pitchbox ($210–300/mo), BuzzStream ($49/mo), Instantly ($37/mo) and Smartlead ($39/mo).

**Owner decisions locked before this plan (2026-11-29):**
1. Self-hosted open source, MIT, PushKit/MailSuite pattern. No hosted SaaS, no billing, no pricing tiers in v1. A hosted paid version is a possible later step only if the project gains traction.
2. Generic cold-outreach engine underneath; backlink outreach is vertical #1 and the launch positioning.
3. Sending only via the user's own accounts: Gmail, Outlook, custom SMTP/IMAP, plus user-key API providers Resend, Amazon SES, Brevo, MailerSend (not MailerLite — it has no single-send/SMTP API; MailerSend is its transactional product). Cloudflare Email Sending included as a bonus provider because the stack is Cloudflare-native (MailSuite precedent).
4. Cloudflare stack: Next.js + TypeScript + Tailwind + shadcn/ui, single Worker via OpenNext, D1, Queues, Cron, R2, KV. No VPS, no Docker requirement, no always-on Node process.
5. "No features cut": this plan specifies the full industry-standard feature set. Phasing (§14) is sequencing so every phase ships a usable product — it is not scope removal. Every feature in §5–§12 lands by the final phase.

---

## 1. Positioning and Competitive Strategy

### 1.1 Who it is for
- Solo bloggers and indie site owners doing backlink outreach (broken-link, resource-page, guest-post, digital PR/HARO-style pitching).
- Freelance SEOs and small agencies running outreach for clients, who need client-ready reports without a $210/mo Pitchbox seat.
- Freelancers and small studios doing cold outreach for client acquisition (the use case the idea came from).
- Anyone who refuses to hand their lead lists and mailbox credentials to a SaaS.

### 1.2 Competitor teardown (checked Nov 2026)

| Product | Price | Strengths to match | Weakness we exploit |
|---|---|---|---|
| Pitchbox | $210/mo annual, $300 monthly | SEO prospecting with Ahrefs/Moz/Semrush/Majestic metrics, prebuilt campaign workflows, AI personalisation, sequences, link monitoring, white-label client reports, SEO CRM | Expensive, closed, your data on their servers, overkill for solos |
| BuzzStream | $49/mo starter; automated follow-ups only from $174/mo Growth | Relationship CRM with full contact history, BuzzMarker prospecting extension, link monitoring, template A/B testing, duplicate-outreach prevention | Entry tier is deliberately crippled (no bulk send, no auto follow-ups) |
| Instantly | $37/mo+ | Unlimited mailboxes, warmup network, sequences, unibox, lead database | Sales-blast framing, no SEO/link concepts, closed SaaS |
| Smartlead | $39/mo+ | Unlimited mailboxes + rotation, warmup, ESP matching, unified inbox with AI reply categorisation, spintax, A/B tests, subsequences, deliverability testing | Same as Instantly; deliverability features depend on their pooled network |
| Lightreach (OSS) | Free, MIT | Self-hosted cold email, own SMTP, IMAP reply polling | Needs an always-on Node server (scheduler/poller live in the process); no backlink/SEO concepts; no Cloudflare deploy |
| Warmbly / Quickly (OSS) | Free self-host; hosted $23/mo+ | Warmup, rotation, unified inbox, light CRM | Small/new (hundreds of stars), Docker/server hosting, sales-only framing |
| Respona | $198/mo / per-placement | Prospect discovery + outreach in one | Pivoting to done-for-you placements; not a tool you own |

### 1.3 Our wedge (why we can give them hard competition)
1. **Only one-click Cloudflare-native outreach tool.** Deploy to Cloudflare button → runs on the user's own free tier, computer off, $0 infra. Every OSS rival needs a server/Docker/Postgres babysat 24/7.
2. **Backlink outreach is a first-class citizen, not a template pack.** Campaign types, fields (target page, broken URL, replacement page, anchor), and the outcome pipeline replied → agreed → published → link verified live → link monitored. No cold-email tool tracks the link; no link tool is free/self-hosted.
3. **Review-first workflow as the default.** Template drafts every email, a human approves/edits/skips one by one, then sends selected / one-by-one / all. Matches how careful outreach actually works and how the owner's own meetBlogging campaign ran (37 verified pitches, Dec follow-ups).
4. **Full feature parity at $0.** Everything the paid tools gate behind $174–300/mo tiers (sequences, rotation, A/B, link monitoring, white-label reports) ships in the free OSS build.
5. **Data ownership story.** Leads, credentials and conversation history never leave the user's Cloudflare account. This is the headline for SEO agencies handling client data.

### 1.4 What we honestly cannot copy (and our answer)
- **Pooled warmup networks** (Instantly/Smartlead warm mailboxes against thousands of other users' mailboxes). A single self-hosted instance has no pool. Our answer (§7): per-mailbox ramp-up schedules, sending jitter/windows, SPF/DKIM/DMARC verification, spam-score checks, engagement rules, and an *optional, opt-in* warmup exchange between mailboxes the same owner controls. We do not fake a network, and the docs say so plainly.
- **Built-in lead databases / prospecting data credits** (Pitchbox/Instantly buy data). Our answer (§6.4): import-first design (CSV from Ahrefs/Semrush/Hunter/Apollo exports), a browser prospecting extension, on-page contact discovery for a pasted URL list, and BYOK enrichment (Hunter/Apollo/etc.) for users who have keys.
- **Done-for-you placements** (Respona). Out of scope by definition — we are a tool, not a service.

---

## 2. Users, Roles and Core Workflows

### 2.1 Roles (single-instance, PushKit/MailSuite precedent)
- **Owner** — installs the instance, full control, only role that can add providers/mailboxes and see credentials.
- **Admin** — manages projects, campaigns, team, settings; cannot reveal stored secrets.
- **Member (Outreach operator)** — builds campaigns, works the review queue, handles inbox.
- **Reviewer/Client (optional, Phase 5)** — read-only or approve-only access to one project's reports and draft queue; powers the freelancer-for-client workflow without giving dashboard access.

### 2.2 The five core workflows (everything else supports these)
1. **Backlink campaign:** create project → choose campaign type (broken link) → import prospects → verify emails → template with variables → review queue (approve/edit/skip) → send (throttled, rotated) → auto follow-up if no reply → reply handled in unified inbox → mark agreed → link checker confirms the link live → link monitoring watches it forever.
2. **Client-acquisition campaign:** same engine, campaign type = client outreach, outcome pipeline = replied → call booked → proposal → won/lost.
3. **Guest-post / PR pitch:** campaign type with pitch-idea field, publication status and live-URL tracking (same link checker).
4. **Inbox day:** open unified inbox → replies auto-classified → respond / snooze / assign / mark outcome → sequences for replied leads are already paused automatically.
5. **Client report:** pick project + date range → generate white-label PDF/CSV report (sent, replies, links won, live links, anchors) → share link or download.

---

## 3. Architecture

### 3.1 Stack (locked to the owner's proven stack)
- Next.js (App Router) + TypeScript (strict) + Tailwind + shadcn/ui, deployed as a single Cloudflare Worker via OpenNext.
- **D1** — all relational data (schema §13). **Queues** — send queue, follow-up queue, link-check queue, inbox-poll queue, each with a dead-letter queue. **Cron Triggers** — follow-up scheduler, inbox polling, link monitoring sweeps, mailbox health checks, report generation. **R2** — CSV imports/exports, attachments, generated reports, tracking-pixel responses are Worker-generated (no storage). **KV** — sessions, rate-limit counters, provider config cache. **Durable Objects** — per-mailbox send lock + daily counter (prevents two workers double-sending from one mailbox), per-domain throttle lock.
- Auth: passwordless OTP/magic-link for owner bootstrap + password + TOTP 2FA for team; session cookies (httpOnly, secure, same-site). Setup token bootstrap on first run (MailSuite precedent).

### 3.2 Sending engine (the heart — design rules)
- **Provider adapter interface** — every provider implements: `send(message)`, `testConnection()`, `getCapabilities()` (supports: webhooks, reply-polling, smtp, api), and optionally `parseWebhook(event)`. Adapters: Gmail (Google OAuth + Gmail API), Outlook (Microsoft Graph), Custom SMTP/IMAP, Resend (REST + Svix webhooks), Amazon SES (SigV4 API + SNS webhooks; SMTP mode also supported), Brevo (REST transactional API + SMTP relay + webhooks), MailerSend (REST + SMTP + webhooks), Cloudflare Email Sending (`send_email` binding).
- **Queue-based sending only.** No email is ever sent inside a web request. Campaign send → jobs enqueued → Queue consumer respects: per-mailbox daily cap, per-mailbox hourly cap, per-recipient-domain daily cap (default 1 for backlink campaigns), sending window + timezone, randomised jitter between sends, campaign throttle. Failed jobs retry with backoff; hard failures land in DLQ and surface in the delivery report.
- **Idempotency everywhere.** Every send job carries a deterministic key (campaign × lead × step); a retried job can never double-send. Every send writes a message record with provider message-id before the provider call returns.
- **Reply/bounce ingestion:** (a) mailbox polling via Gmail API history / Microsoft Graph delta / IMAP (Cron + Queue, incremental cursors stored per mailbox); (b) provider webhooks for API providers (delivery, bounce, complaint, open where offered); (c) bounce messages detected in polled mailboxes and parsed (DSN detection). All three normalise into one event stream (§13 `message_events`).
- **Threading:** follow-ups send in the same thread (In-Reply-To / References headers; Gmail threadId / Graph conversationId) so a sequence reads as one conversation, never as new cold emails.

### 3.3 Tracking
- Open tracking (optional per campaign, off by default for backlink campaigns — deliverability note in UI) via a 1×1 Worker-served pixel on the user's own domain/Worker URL; click tracking (optional, off by default) via Worker redirect with link rewriting. Custom tracking domain supported via a Worker route on the user's domain. Bot/open-proxy filtering heuristics (Apple MPP prefetch flagged, not counted as a human open).

### 3.4 Security (industry standard, non-negotiable)
- All provider credentials, SMTP passwords, OAuth refresh tokens and API keys encrypted at rest with AES-GCM; the encryption key lives only in a Worker secret, never in D1. Secrets are write-only in the UI (never displayed back).
- OAuth state + PKCE for Google/Microsoft; token refresh handled centrally; revoked-token state surfaces as a mailbox health alert.
- CSRF protection, strict security headers, rate-limited auth endpoints, audit log (who sent/approved/edited what, when), session revocation, TOTP 2FA, backup export (full JSON/CSV) and full data wipe from settings.
- Webhook signature verification per provider (Svix for Resend, SNS signature for SES, shared-secret/token for Brevo/MailerSend).
- Dependency + secret scanning in CI; no telemetry, no phone-home, no external calls except the providers/APIs the owner configured. This is a stated product guarantee in the README.

### 3.5 Free-tier capacity envelope (documented in README, verified in Phase 0)
Workers free: 100k requests/day; D1 free: 5M rows read / 100k written per day; Queues free: 10k ops/day (~3,300 messages). A solo user sending 50 emails/day with follow-ups, polling and link checks uses a small fraction. The admin dashboard shows free-tier meters (MailSuite precedent) with a warning before any limit is approached; Workers Paid ($5) removes the ceiling and the setup guide says when it's worth it.

---

## 4. Information Architecture (screens)

1. **Setup wizard** (first run): create owner → name instance → connect first mailbox/provider (guided per provider, with DNS checker for SPF/DKIM/DMARC) → test send → optional team invite → done. One-click goal at every step; a step-by-step fallback guide per provider lives in docs.
2. **Dashboard:** today's sends, replies waiting, bounces needing action, follow-ups due, links won this month, mailbox health strip, campaign table.
3. **Projects:** list, create (name, website, your pages/assets library), project home (campaigns, contacts, links, reports).
4. **Contacts (CRM):** table with search/filter/tags/lists, contact detail with full activity timeline (every email, reply, note, link across all campaigns), import wizard, suppression list.
5. **Campaigns:** list by project; campaign builder (type → leads → template/sequence → review → schedule → launch); campaign detail (funnel stats, steps, leads table with per-lead status, A/B results).
6. **Review Queue:** the signature screen — one lead at a time (and a bulk table mode), rendered email with variables filled, edit in place, approve / skip / send now, keyboard shortcuts, progress bar.
7. **Inbox:** unified, filter by campaign/mailbox/classification, thread view, reply composer (with templates/snippets), assign/snooze/outcome controls.
8. **Links (backlink vertical):** opportunities pipeline (kanban by status), link records (live URL, anchor, dofollow, first seen, last checked), monitoring alerts (link removed/changed).
9. **Templates:** library (mine + built-in packs per campaign type), editor with variables/spintax preview, spam-check.
10. **Mailboxes & Providers:** connections list, per-mailbox caps/windows/signature, health panel (auth status, DNS checks, bounce/complaint rates), provider keys (API family) with the terms-warning badges (§5.2).
11. **Reports:** campaign/project reports, white-label settings (logo, name), export PDF/CSV, shareable read-only report link (tokenised, revocable).
12. **Settings:** instance, team & roles, sending defaults, compliance (physical address footer, opt-out handling), notifications, API keys + webhooks, data (export/wipe), audit log.
13. **Prospecting extension (Phase 4):** browser extension — save the page you're on as a prospect (URL, title, discovered emails/socials, SEO metric fields), one click into a chosen list.

---

## 5. Sending Providers (locked list)

### 5.1 Mailbox family (recommended for outreach)
| Provider | Send via | Replies/bounces via | Notes |
|---|---|---|---|
| Gmail / Google Workspace | Gmail API (OAuth) | Gmail API history polling | Primary path; per-user Google Cloud project option documented for self-hosters who exceed the shared OAuth app limits |
| Outlook / Microsoft 365 | Microsoft Graph (OAuth) | Graph delta polling | Same pattern as Gmail |
| Custom mailbox | SMTP (STARTTLS/SSL) | IMAP polling | App-password friendly; connection tester with plain-English error translation |

### 5.2 API family (user's own key — with in-app terms warning)
Resend, Amazon SES, Brevo, MailerSend, + Cloudflare Email Sending.
- These providers' terms prohibit unsolicited cold outreach (Resend names "cold outreach" explicitly). In the UI they carry a warning badge on cold-outreach campaigns: "This provider prohibits unsolicited email in its terms — the account risk is yours." They are presented as first-class for *transactional-style and opted-in* sending and for users who accept that risk knowingly. The README/docs carry the same warning; marketing copy never claims these are cold-email channels.
- Delivery/bounce/complaint events arrive by webhook; **replies still land in a normal inbox**, so reply detection for an API-sent campaign requires a connected reply mailbox (Gmail/Outlook/IMAP) set as reply-to — the campaign builder enforces/warns this.

### 5.3 Provider spike (Phase 0, go/no-go)
Raw SMTP from a Worker (TCP sockets + STARTTLS upgrade) is the one unproven technical risk. Phase 0 spikes, in order: Gmail API send+poll, Graph send+poll, SMTP send via Workers `connect()` with `startTls`, IMAP polling from a Worker. If raw SMTP/IMAP from Workers proves unreliable, the fallback — decided in Phase 0, not mid-build — is: mailbox sending via Gmail/Graph APIs + SMTP *relays of the API providers* (Resend/SES/Brevo/MailerSend all expose SMTP endpoints through HTTPS-wrapped APIs where possible), and custom-SMTP support moves to an optional tiny companion sender (documented, still self-hosted). The plan does not proceed past Phase 0 until sending works end-to-end on at least Gmail + one API provider with a real inbox test.

---

## 6. Leads, Contacts and Prospecting

### 6.1 Import
CSV/Excel import with visual column mapping (name, email, website, target page, custom fields…), sample-row preview, dedupe on import (by email, and by domain for backlink campaigns), invalid-row report with download, list/tag assignment, import history with undo. Paste-from-clipboard import (from Sheets) and Google Sheets URL import.

### 6.2 Contact record (CRM — BuzzStream parity)
Custom fields (typed: text, URL, number, date, select), tags, lists, segments (saved filters), global search, full activity timeline, notes, tasks/reminders, "last contacted / do-not-contact-again" guard: the builder warns or blocks when a contact was emailed within a configurable window (default 30 days) or is on the suppression list — duplicate-outreach prevention across the whole instance, not just one campaign.

### 6.3 Email verification
Built-in free checks on every lead: syntax, disposable-domain list, MX lookup, role-account flag (info@, support@…), catch-all flag. Optional BYOK deep verification (user's own key for a verifier of their choice via a generic verifier adapter) with results stored (valid / risky / invalid). Invalid leads are quarantined, never silently sent to. Bounce outcomes feed back into lead status automatically.

### 6.4 Prospecting (Pitchbox parity, import-first)
- Import from SEO tool exports: Ahrefs / Semrush / Moz CSV column presets map DR/DA, traffic, referring domains onto prospect records automatically.
- URL-list discovery: paste a list of target pages → the Worker fetches each page (respecting robots + rate limits) and extracts contact emails, contact-page links, and social profiles found on the page, for human review before saving (no silent scraping at scale; per-run caps documented).
- Browser extension (§4.13) for prospecting while browsing.
- Prospect fields for backlink work: target site, target page, page type (resource / roundup / blog / directory), DR/DA (manual or imported), contact name/role, status.

---

## 7. Deliverability Toolkit (Smartlead/Instantly parity, honest version)
- **Pre-flight DNS checker** per sending domain: SPF, DKIM (per provider), DMARC — with copy-paste fix instructions per registrar/DNS host.
- **Spam-content check** on every draft: spam-trigger words, link count, image:text ratio, URL shorteners, missing plain-text part (we always send multipart with a real plain-text version).
- **Sending discipline built in:** per-mailbox daily caps (default 40, hard ceiling configurable), hourly caps, jitter, sending windows in the mailbox's timezone, weekday-only option, ramp-up mode for new mailboxes (day-by-day volume ladder over 2–3 weeks), automatic pause of a mailbox whose bounce rate exceeds 4% or complaint signals appear.
- **List-Unsubscribe header** (one-click unsubscribe) + opt-out link handling; opt-outs go to the global suppression list instantly and cancel all pending steps instance-wide.
- **ESP-aware notes:** docs explain Gmail/Outlook limits and secondary-domain practice; the tool never encourages buying lists and the import flow shows a consent/source reminder.
- **Inbox placement self-test:** send a test to your own seed addresses (your other mailboxes) and record inbox/spam placement manually confirmed — a lightweight, honest version of "SmartDelivery" without a fake network.
- Custom tracking domain; tracking off by default for backlink campaigns.

---

## 8. Campaigns and Sequences

### 8.1 Campaign types (prebuilt workflows — Pitchbox parity)
Backlink: broken-link replacement, resource-page inclusion, guest-post pitch, link insertion/niche edit, digital PR / expert-quote (HARO-style), podcast/community pitch, directory submission follow-up. General: client outreach, partnership, sales, recruiting, custom (blank). Each type ships with: the right lead fields, a pipeline, and a built-in template pack (the owner's 8 proven meetBlogging outreach templates are the seed content, generalised).

### 8.2 Builder
- Steps: multi-step sequences (email steps + "task" steps e.g. "post in their community"), per-step delay in business days, per-step conditions (only if no reply / only if opened — open-condition off by default with a reliability note).
- Variants: A/B per step (subject and/or body), auto winner selection by reply rate after a configurable sample, spintax support with a live preview of generated variants, variable engine (`{{firstName}}`, `{{targetPage.title}}`, any custom field) with per-lead fallback values and a missing-variable blocker in the review queue.
- Personalisation modes: (a) template + variables; (b) per-lead handcrafted email (write each one); (c) hybrid — template draft per lead, hand-edited in the review queue; (d) optional AI drafting/personalisation with the user's own AI key (BYOK: OpenAI / Anthropic / Gemini / OpenRouter) — prompts are visible and editable, AI output always lands in the review queue, never auto-sends. AI is an accelerator, never an autopilot.
- Sending modes: send selected / send one-by-one from the queue / send all approved; schedule start date/time; pause/resume; per-campaign mailbox selection and rotation across selected mailboxes.
- Safety rails: daily campaign cap, one-email-per-domain-per-day default for backlink types, global contact-cooldown check at enqueue time, suppression check at enqueue *and* at send time.

### 8.3 Outcomes and pipelines
Per-type outcome pipelines (§2.2). Every lead in a campaign has a status; outcomes can be set manually, from the inbox (reply classification), or automatically (bounce → dead; link detected → won). Dead-lead workflow (the owner's original requirement): a hard-bounced lead is flagged with the bounce reason → actions: edit email address and re-queue, replace with another contact at the same site, or drop the lead (with reason) — all from the delivery report.

---

## 9. Unified Inbox and Reply Handling
- One inbox for all mailboxes, campaigns and projects: thread list, filters (unread, needs reply, classification, campaign, assignee), full thread view, reply/reply-all/forward, templates/snippets, signatures per mailbox.
- **Automatic reply detection** pauses that lead's sequence instantly (all providers/paths in §3.2).
- **Classification:** rule-based first (bounce DSN, out-of-office auto-reply detection, unsubscribe requests) + optional AI classification with BYOK key (interested / not interested / neutral / referral / OOO) — rules alone must keep the product fully functional without any AI key.
- OOO handling: sequence auto-resumes after the stated return date (parsed when possible, else a default delay).
- Assignment, internal notes, snooze, follow-up tasks, "mark outcome" shortcuts that update the campaign pipeline and (for backlink) prompt to add the live link URL.

---

## 10. Backlink Vertical (the differentiator, in full)
- **Opportunity pipeline:** prospect → pitched → in conversation → agreed → published → link live → (lost). Kanban + table views.
- **Link records:** your page (asset), target page, live URL, anchor text, dofollow/nofollow, rel attributes, first-seen and last-checked timestamps, HTTP status of the target page.
- **Automatic link verification:** when a lead is marked published (or a live URL is added), a Queue job fetches the page and confirms your link exists, capturing anchor + rel. No manual checking.
- **Link monitoring:** Cron-scheduled re-checks (weekly default, configurable) of every live link; alerts (dashboard + optional email/push notification) when a link is removed, the page 404s, the anchor changes, or the link becomes nofollow. A lost link can spawn a re-outreach task/campaign in one click (Pitchbox parity).
- **Asset library:** per project, the pages you pitch (URL, title, description, preferred anchors) — templates pull from it.
- **Reports for the vertical:** links won, win rate per campaign type, time-to-live, lost links, per-asset performance.

---

## 11. Reporting and Analytics
- Campaign funnel: queued → sent → delivered → bounced (hard/soft) → opened (if tracking on) → replied → positive replies → outcomes (links won / calls booked). Rates per step, per variant, per mailbox, per template.
- Delivery report (the owner's original requirement, first-class): per campaign, every failure with provider, reason and bounce class, with the dead-lead actions (§8.3) inline.
- Project and instance dashboards; date ranges; CSV export of everything; **white-label client reports** (PDF + shareable link) with the freelancer's/agency's own branding — the feature that makes this a tool SEO freelancers can sell services with.
- Mailbox health report: volume, bounce/complaint rates, DNS status, cap utilisation.

---

## 12. Platform, API and OSS Product Requirements
- **REST API** (token-authenticated) for contacts, campaigns, sends and reports + **outgoing webhooks** (reply received, bounce, link won, link lost, campaign finished) — Zapier/Make/n8n connect through webhooks without native integrations.
- **Notifications:** in-app centre; optional email digest and web-push (PushKit VAPID pattern) for replies and link-lost alerts.
- **Data portability:** one-click full export (contacts, campaigns, messages, links) and import from BuzzStream/Pitchbox/Instantly CSV exports (column presets).
- **PWA:** installable, fast, keyboard-first on desktop (review queue shortcuts), responsive to phone size for inbox triage.
- **Accessibility/i18n:** WCAG-conscious components, English UI at launch with an i18n framework in place (PushKit precedent for community translations).
- **OSS product files:** MIT LICENSE, README (features, screenshots, one-click deploy, honest limits incl. §1.4 and provider terms warnings), CONTRIBUTING, CODE_OF_CONDUCT, SECURITY.md, issue/PR templates, CHANGELOG, semantic versioning, GitHub Actions CI (typecheck, lint, tests, build, wrangler dry-run), tagged releases.
- **Docs site/folder:** install guide, per-provider setup guides, deliverability guide, campaign playbooks per type, API reference, FAQ, upgrade guide.
- **Distribution assets (launch phase):** demo screenshots/GIF, comparison page content (vs Pitchbox/BuzzStream/Instantly/Lightreach), awesome-selfhosted submission, Product Hunt / Hacker News launch checklist — all owner-triggered, prepared by the build.

---

## 13. Data Model (D1, outline)
`users, sessions, team_invites, projects, project_assets, contacts, contact_fields, lists, tags, contact_tags, suppressions, mailboxes, providers, campaigns, campaign_steps, campaign_variants, campaign_leads, drafts_review_queue (as campaign_lead state), messages, message_events, threads, inbox_assignments, notes, tasks, templates, links, link_checks, reports, api_keys, webhook_subscriptions, webhook_deliveries, notifications, audit_log, settings, ai_configs, verification_results, import_jobs`
Key invariants: a message belongs to exactly one campaign lead + step; a suppression is global and checked at enqueue and send; a link belongs to a project asset + a contact/campaign; every state change on a lead writes an activity event (the CRM timeline is a view over events, not a separate log).

---

## 14. Build Phases (sequencing, not scope-cutting)

> Estimate basis: owner's proven pace with PushKit (~1 week for a full platform) and MailSuite (~11-week plan, core delivered fast). Full scope below ≈ **7–9 weeks** of focused build at that pace. Each phase ends with the verification gate in §15 — a phase is not "done" until its gate passes.

- **Phase 0 — Spikes, name check, foundation (week 1):** provider spikes (§5.3) with real inbox tests; name availability check; repo scaffold (Next/OpenNext/D1/Queues/Cron), auth + setup-token bootstrap, CI, design system, free-tier meters. **Gate:** one real email sent and one real reply detected through Gmail and through one API provider, on Cloudflare, end to end.
- **Phase 1 — Mailboxes, providers, deliverability base (week 2):** all adapters (§5), mailbox management, signatures, caps/windows, DNS checker, test-send, credential encryption, provider warning badges.
- **Phase 2 — Contacts and campaigns core (weeks 3–4):** CRM + import + verification (built-in checks), campaign builder (types, templates, variables, spintax, A/B), review queue, send engine with all safety rails, delivery report + dead-lead workflow. **Gate:** a real 30-lead backlink campaign run end-to-end on the owner's own meetBlogging follow-up list.
- **Phase 3 — Inbox and sequences (week 5):** unified inbox, reply/bounce ingestion (polling + webhooks), classification (rules; AI BYOK), follow-up automation, OOO handling, subsequences (steps triggered by outcomes).
- **Phase 4 — Backlink vertical complete + prospecting (week 6):** opportunity pipeline, link verification + monitoring + lost-link re-outreach, asset library, URL-list discovery, SEO-tool import presets, browser extension.
- **Phase 5 — Reporting, API, team (week 7):** analytics, white-label reports + share links, REST API + webhooks, team roles + reviewer role, notifications, PWA polish, audit log.
- **Phase 6 — Hardening and launch (weeks 8–9):** deliverability toolkit completion (ramp-up mode, seed self-test), import presets from rival tools, full QA pass (§15), docs complete, README + distribution assets, v1.0.0 tagged release. Hosted-version decision point (only if traction signals appear — not part of this plan).

## 15. Verification Gate (applies to every phase — owner's standard)
TypeScript strict clean; lint 0 errors; unit tests for the send engine, throttles, dedupe, suppression and link checker; provider adapters mock-tested + live-tested where accounts exist (gaps declared honestly, MailSuite precedent); Playwright pass over the five core workflows (§2.2) with 0 console errors; fresh-D1 migration smoke test; wrangler dry-run; an independent count/check of anything reported as done. Nothing is reported complete on a builder's word alone.

## 16. Risks and Open Decisions
1. **SMTP/IMAP from Workers** — the Phase 0 spike decides the fallback (§5.3). Do not build UI before this gate.
2. **Google/Microsoft OAuth for self-hosters** — each installer may need their own Google Cloud / Azure app for production-scale use; the setup wizard must walk this honestly (it is the main install-friction risk, and the docs must be excellent).
3. **Name** — decided: infyOutreach (owner naming rule, 2026-11-29).
4. **Scope discipline** — this is a flagship-sized build. Per the owner's one-active-project rule, it should be scheduled deliberately (it does not fit inside the current portfolio sprint ending 1 Dec as a side task); the plan is ready to start when he names it the active project.
5. **Provider terms** — API-provider warnings (§5.2) are a product requirement, not legal decoration; keep them in UI, docs and marketing copy.
6. **No warmup pool** — marketed honestly (§1.4); do not let launch copy imply network warmup.

---
*Plan written 2026-11-29. Decisions in the header are the owner's; competitor prices/features checked Nov 2026; Cloudflare free/paid limits per Cloudflare's published pricing.*

---

## v2.0.0 addendum (2026-12-04) — FoxReach parity, open-source

Shipped: MCP server (42 tools), warmup engine + deliverability dashboard with
auto-pause, credit-free Assistant on a 5-provider BYOK layer, credit-free Lead
Finder, Agency mode, mailbox setup wizard, custom tracking domains, SDKs
(TypeScript/Python), CLI, and n8n/Zapier/Make automation endpoints. No plan
limits, credits or feature gates were added — by design. Full table and
honest limits: `docs/FOXREACH-GAP-ANALYSIS.md`.
