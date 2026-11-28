# Gmail (Google OAuth + Gmail API)

Recommended for outreach. Sending and reply polling both go through the Gmail API — no app passwords, no IMAP scraping.

## Get the credentials

1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and create (or pick) a project.
2. Enable the **Gmail API** (APIs & Services → Library).
3. Configure the **OAuth consent screen** (External; add your own address as a test user while in testing mode, or publish the app for ongoing use).
4. Create credentials → **OAuth client ID** → type *Web application*.
5. Add the authorised redirect URI shown in infyOutreach under **Settings → Providers → Gmail** (it is your instance URL + the Gmail OAuth callback path shown there — copy it exactly).
6. Copy the **Client ID** and **Client Secret**.

## Enter it in infyOutreach

Settings → Providers → Gmail: paste Client ID and Client Secret, save, then click **Connect mailbox** and sign in with the Google account you want to send from. Approve the Gmail send/read scopes. OAuth uses state + PKCE; the refresh token is stored encrypted and never displayed again.

## DNS: SPF, DKIM, DMARC

Set these DNS records on the **sending domain** (use a secondary domain for cold outreach — see `docs/deliverability.md` — never your main domain):

- **SPF** — one TXT record at the root: `v=spf1 include:<provider-include> -all`. A domain may have only one SPF record; merge includes, do not add a second.
- **DKIM** — add the CNAME/TXT records the provider shows you, then verify in the provider dashboard *and* in infyOutreach's DNS checker before sending.
- **DMARC** — TXT record at `_dmarc`: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`, watch the reports for 1–2 weeks, then move to `p=quarantine` and finally `p=reject`.

Send a test email to yourself and confirm SPF, DKIM and DMARC all show `pass` in the message headers before launching any campaign.

For Google Workspace domains, generate DKIM in Google Admin (Apps → Google Workspace → Gmail → Authenticate email) and use `include:_spf.google.com` in SPF. Personal `@gmail.com` addresses cannot set custom DNS — use a Google Workspace domain you control for outreach.

## Webhooks / events

Gmail has no delivery webhooks. infyOutreach polls the Gmail API history on a Cron schedule via the `infyoutreach-inbox` queue for replies, and detects bounces from delivery-status messages in the mailbox. There is no webhook URL to register for Gmail.

## Limits to respect

Google Workspace sending limits apply (2,000 external recipients/day per account at most) — stay far below them for cold outreach: 20–50/day per mailbox after ramp-up. See `docs/deliverability.md`.
