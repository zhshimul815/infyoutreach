# Deliverability

Deliverability is not a setting you turn on. It is the sum of your domain setup, your list quality, your volume pattern and your copy. infyOutreach enforces the mechanical parts (caps, windows, jitter, ramp-up, suppression) — the rest is on you, and this guide is the honest version.

## Use secondary domains — never your main domain

Buy lookalike secondary domains for cold outreach (e.g. `getyoursite.com`, `tryyoursite.co` if your main site is `yoursite.com`). Set up 1–3 mailboxes per secondary domain. If a secondary domain's reputation burns, your main domain — your website, your invoices, your real email — is untouched. Redirect the secondary domain to your main site so anyone who checks it lands somewhere real.

## Authentication: SPF, DKIM, DMARC (non-negotiable)

No campaign should send from a domain missing any of these. infyOutreach's setup wizard checks all three.

- **SPF** — one TXT record listing who may send for the domain. One record only; merge includes.
- **DKIM** — cryptographic signing. Enable it at the provider, publish the record, verify it shows `dkim=pass`.
- **DMARC** — start at `p=none` with aggregate reports (`rua`) for 1–2 weeks, then `p=quarantine`, then `p=reject`. Read the reports: they show who else is sending as your domain.

Test before every new domain launch: send to your own Gmail address, open "Show original", confirm SPF/DKIM/DMARC all `pass` and the From domain aligns.

## Caps and ramp-up ladder

infyOutreach defaults (per mailbox — set them in Settings, enforce them in the queue):

| Stage | Daily cap | Duration |
|---|---|---|
| New mailbox, week 1 | 5–10/day | Days 1–7 |
| Week 2 | 15–20/day | Days 8–14 |
| Week 3 | 25–30/day | Days 15–21 |
| Established | 30–50/day max | Ongoing |

- Never jump a stage because a campaign is urgent. Urgency is how domains die.
- **Per-domain cap:** default 1 email/day to the same recipient domain for backlink campaigns (editable per campaign). Pitching five people at the same site on one day reads as a blast, because it is one.
- **Sending windows:** send in the recipient's business hours, in their timezone. infyOutreach spaces sends with randomised jitter inside the window.
- Keep bounce rate under 2% and spam complaints under 0.1%. If either spikes, **stop the campaign**, fix the list or the copy, and resume at a lower cap.

## List hygiene

- Verify every address before first send (built-in verification: syntax, MX, SMTP-level). Remove hard-invalid addresses; do not "try anyway".
- Never send to role/scraped lists you cannot explain the source of. Import-first means *your* research, not a purchased dump.
- Honour suppression instantly and permanently: unsubscribes, hard bounces and complaints are suppressed automatically and never re-emailed, even if re-imported.
- Clean out contacts that have bounced or gone silent across multiple campaigns instead of re-pitching them forever.

## Copy that stays out of spam

- Plain text or near-plain HTML. No image-only emails, no URL shorteners, no attachment on first touch.
- One clear ask, one link where possible. Link-heavy first emails trip filters and readers alike.
- Personalise with a real, checkable detail (the broken page, the specific article) — merge-tag-only "personalisation" fools nobody.
- Run templates through infyOutreach's spam-score check before launch, and keep open/click tracking **off** for backlink campaigns (tracking pixels and redirect links hurt more than the data helps at this volume; both are off by default).

## Compliance basics (not legal advice)

- **CAN-SPAM (US):** truthful subject lines, a real physical postal address, a working unsubscribe/opt-out honoured promptly (infyOutreach suppresses automatically), and no deceptive routing info.
- **GDPR / PECR (EU/UK):** cold B2B email generally relies on legitimate interests — document your reasoning, target people for whom the pitch is genuinely relevant to their role, identify yourself, and honour objection/erasure requests immediately. Consumer addresses are stricter; when in doubt, do not send.
- Everywhere: if someone says no — in any wording — that is a no. The reply classifier flags it; the sequence pauses; the suppression list remembers.

## What infyOutreach cannot do for you

There is no pooled warmup network (see README, "Honest limits"). No tool can make an unwarmed domain with a bad list land in the inbox. Ramp-up, authentication, hygiene and restraint are the whole game — they work, and they are slower than the sales pages promise.
