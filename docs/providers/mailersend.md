# MailerSend

Sends through your own MailerSend account (the transactional product from the MailerLite family — MailerLite itself has no single-send/SMTP API, which is why infyOutreach integrates MailerSend).

> **⚠️ Terms warning:** MailerSend's terms prohibit unsolicited cold outreach. Using MailerSend for first-touch cold email risks suspension of **your** MailerSend account. Mailbox providers (Gmail, Outlook, SMTP) are the recommended outreach route. Use MailerSend for opted-in or existing-relationship mail.

## Get the credentials

1. Sign in at [mailersend.com](https://www.mailersend.com/), add and verify your sending domain (MailerSend lists the DNS records to publish).
2. Go to **Integrations / API tokens → Create token** with sending access for that domain, and copy the token (shown once).
3. SMTP mode is also available under the domain's SMTP settings.

## Enter it in infyOutreach

Settings → Providers → MailerSend: choose API or SMTP, paste the token/credentials and verified from-address, then **Test connection**. The token is stored encrypted and never displayed again.

## DNS: SPF, DKIM, DMARC

Set these DNS records on the **sending domain** (use a secondary domain for cold outreach — see `docs/deliverability.md` — never your main domain):

- **SPF** — one TXT record at the root: `v=spf1 include:<provider-include> -all`. A domain may have only one SPF record; merge includes, do not add a second.
- **DKIM** — add the CNAME/TXT records the provider shows you, then verify in the provider dashboard *and* in infyOutreach's DNS checker before sending.
- **DMARC** — TXT record at `_dmarc`: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`, watch the reports for 1–2 weeks, then move to `p=quarantine` and finally `p=reject`.

Send a test email to yourself and confirm SPF, DKIM and DMARC all show `pass` in the message headers before launching any campaign.

Publish exactly the SPF, DKIM and (recommended) DMARC records MailerSend lists for your domain, and wait for its dashboard to show the domain as verified.

## Webhook

In MailerSend → Webhooks, add:

```
https://your-domain/api/webhooks/mailersend
```

Enable activity (delivered), hard bounce, soft bounce, spam complaint and unsubscribe events, and paste the webhook signing secret into infyOutreach's MailerSend settings for signature verification.
