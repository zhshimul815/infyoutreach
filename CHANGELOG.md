# Changelog

All notable changes to infyOutreach are recorded here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow Semantic Versioning.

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
