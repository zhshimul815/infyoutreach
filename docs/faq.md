# FAQ

**Is infyOutreach really free?**
Yes. MIT-licensed, no pricing tiers, no feature gates, no hosted upsell inside the product. Your only costs are your own Cloudflare account (free tier is enough to start) and whatever your email providers charge you.

**Where does my data live?**
In your Cloudflare account: contacts and campaigns in D1, files and reports in R2. The infyOutreach project has no server that sees your data, and the software contains no telemetry or phone-home code.

**Is there a hosted version?**
No. infyOutreach is self-hosted only. Deployment is one Worker on Cloudflare — see `docs/install.md`.

**Can I use it just for sales/client outreach, not backlinks?**
Yes. Backlink outreach is the first-class vertical (pipeline, link verification, monitoring), but the engine is generic: client-outreach, sales, partnership and recruiting campaign types ship built in.

**Why is there no warmup network?**
Because a single self-hosted instance has no pool of other users' mailboxes to warm against, and pretending otherwise would be dishonest. infyOutreach gives you ramp-up ladders, DNS verification, spam-score checks and sending discipline instead. See README, "Honest limits".

**Why is there no built-in lead database?**
infyOutreach is import-first by design: CSV imports from Ahrefs/Semrush/Hunter/Apollo, the browser extension, and BYOK enrichment with your own keys. You own your list; you are not renting ours (there is no "ours").

**Which provider should I send cold outreach from?**
A mailbox provider — Gmail (Google Workspace), Outlook/Microsoft 365, or custom SMTP — on a secondary domain, ramped up gradually. Resend, Amazon SES, Brevo and MailerSend prohibit unsolicited cold outreach in their terms; using them for cold mail risks your account with them. See the provider guides and `docs/deliverability.md`.

**Can I send from my main domain?**
You can; you should not. One spam complaint cluster can damage the domain your website and real email depend on. Secondary domains exist precisely so outreach risk stays isolated.

**How many emails can I send on the free tier?**
Cloudflare free quotas (100k Worker requests/day, ~10k Queue ops/day) comfortably cover ~50 emails/day with follow-ups, polling and link checks. The dashboard meters warn before you near a limit; Workers Paid ($5/mo) lifts the ceiling.

**What happens when a lead replies mid-sequence?**
The sequence pauses for that lead automatically, the reply lands in the unified inbox with a rule-based classification, and you take over as a human.

**How does link verification work?**
When an outcome is marked published/agreed, infyOutreach fetches the page and checks your link, target URL and anchor are actually present. Monitoring then re-checks live links on a schedule and fires `link.lost` if one disappears.

**I forgot my SETUP_TOKEN / APP_SECRET. What now?**
`SETUP_TOKEN` only gates first-run setup — reset it any time with `npx wrangler secret put SETUP_TOKEN`. `APP_SECRET` is different: it encrypts stored provider credentials. If it is lost, those credentials cannot be decrypted and must be re-entered. Keep it in a password manager.

**Can a client see reports without an account?**
Yes — white-label reports have share links (PDF/CSV also downloadable). Share links show that report only, not your dashboard.

**How do I back up or leave?**
Settings → Export produces a full JSON/CSV export of your data, and your D1/R2 data is yours in your Cloudflare account regardless. See `docs/upgrade.md` for the backup-before-upgrade routine.
