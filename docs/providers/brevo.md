# Brevo

Sends through your own Brevo account via its transactional API (SMTP relay also supported).

> **⚠️ Terms warning:** Brevo's terms prohibit unsolicited cold outreach. Using Brevo for first-touch cold email risks suspension of **your** Brevo account. Mailbox providers (Gmail, Outlook, SMTP) are the recommended outreach route. Use Brevo for opted-in or existing-relationship mail.

## Get the credentials

1. Sign in at [brevo.com](https://www.brevo.com/), add and verify your sender domain under Senders & IP / Domains.
2. Go to **SMTP & API → API Keys → Generate a new API key**, name it `infyOutreach`, and copy the key (starts with `xkeysib-`).
3. For SMTP mode instead, use the SMTP credentials on the same page (login + SMTP key) with `smtp-relay.brevo.com`.

## Enter it in infyOutreach

Settings → Providers → Brevo: choose API or SMTP, paste the key/credentials and verified sender, then **Test connection**. The key is stored encrypted and never displayed again.

## DNS: SPF, DKIM, DMARC

Set these DNS records on the **sending domain** (use a secondary domain for cold outreach — see `docs/deliverability.md` — never your main domain):

- **SPF** — one TXT record at the root: `v=spf1 include:<provider-include> -all`. A domain may have only one SPF record; merge includes, do not add a second.
- **DKIM** — add the CNAME/TXT records the provider shows you, then verify in the provider dashboard *and* in infyOutreach's DNS checker before sending.
- **DMARC** — TXT record at `_dmarc`: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`, watch the reports for 1–2 weeks, then move to `p=quarantine` and finally `p=reject`.

Send a test email to yourself and confirm SPF, DKIM and DMARC all show `pass` in the message headers before launching any campaign.

Publish the SPF include and DKIM record Brevo shows on its domain-authentication page for your domain, and verify them in Brevo before sending.

## Webhook

In Brevo → Transactional → Webhooks, add:

```
https://your-domain/api/webhooks/brevo
```

Enable delivered, hard bounce, soft bounce, spam complaint and unsubscribe events. If Brevo shows a webhook secret/token, paste it into infyOutreach's Brevo settings so events can be verified.
