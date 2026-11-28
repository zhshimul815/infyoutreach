# Outlook / Microsoft 365 (Microsoft Graph)

Recommended for outreach. Sending and replies go through Microsoft Graph.

## Get the credentials

1. Go to the [Azure Portal](https://portal.azure.com/) → App registrations → **New registration**. Name it e.g. `infyOutreach`. Choose the account type that matches your mailboxes (single tenant for your own Microsoft 365 org is fine).
2. Note the **Application (client) ID** and **Directory (tenant) ID**.
3. Under **Certificates & secrets**, create a **client secret** and copy its *value* immediately (it is shown once).
4. Under **API permissions**, add Microsoft Graph **delegated** permissions: `Mail.Send`, `Mail.ReadWrite`, `offline_access`, `openid`, `profile` — then grant admin consent if your org requires it.
5. Under **Authentication**, add a Web redirect URI: the exact callback URL shown in infyOutreach under **Settings → Providers → Outlook**.

## Enter it in infyOutreach

Settings → Providers → Outlook: paste Client ID, Tenant ID and Client Secret, save, then **Connect mailbox** and sign in with the Microsoft account you will send from. Tokens are stored encrypted and never displayed again.

## DNS: SPF, DKIM, DMARC

Set these DNS records on the **sending domain** (use a secondary domain for cold outreach — see `docs/deliverability.md` — never your main domain):

- **SPF** — one TXT record at the root: `v=spf1 include:<provider-include> -all`. A domain may have only one SPF record; merge includes, do not add a second.
- **DKIM** — add the CNAME/TXT records the provider shows you, then verify in the provider dashboard *and* in infyOutreach's DNS checker before sending.
- **DMARC** — TXT record at `_dmarc`: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`, watch the reports for 1–2 weeks, then move to `p=quarantine` and finally `p=reject`.

Send a test email to yourself and confirm SPF, DKIM and DMARC all show `pass` in the message headers before launching any campaign.

For Microsoft 365, SPF uses `include:spf.protection.outlook.com`. Enable DKIM in the Microsoft 365 Defender portal (Email & collaboration → Policies & rules → DKIM) and publish the two CNAMEs it gives you (`selector1` / `selector2`).

## Webhooks / events

infyOutreach polls Microsoft Graph with delta queries on a Cron schedule via the `infyoutreach-inbox` queue for replies and bounce messages. No webhook registration is required for the mailbox flow. If your deployment exposes provider webhooks, the pattern is `https://your-domain/api/webhooks/outlook`.

## Limits to respect

Microsoft 365 throttles aggressive senders hard. Keep cold outreach to 20–50/day per mailbox after ramp-up, on secondary domains. See `docs/deliverability.md`.
