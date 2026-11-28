# Resend

Sends through your own Resend account via its REST API; delivery events return via Resend (Svix) webhooks.

> **⚠️ Terms warning:** Resend's terms prohibit unsolicited cold outreach. Using Resend for first-touch cold email risks warning, throttling or termination of **your** Resend account. Mailbox providers (Gmail, Outlook, SMTP) are the recommended outreach route. Use Resend for opted-in or existing-relationship mail.

## Get the credentials

1. Sign in at [resend.com](https://resend.com/) and verify your sending domain there (Resend walks you through its DNS records).
2. Go to **API Keys → Create API Key**, give it sending permission for that domain, and copy the key (shown once, starts with `re_`).

## Enter it in infyOutreach

Settings → Providers → Resend: paste the API key and the verified from-domain/address, then **Test connection** (sends a test email). The key is stored encrypted and never displayed again.

## DNS: SPF, DKIM, DMARC

Set these DNS records on the **sending domain** (use a secondary domain for cold outreach — see `docs/deliverability.md` — never your main domain):

- **SPF** — one TXT record at the root: `v=spf1 include:<provider-include> -all`. A domain may have only one SPF record; merge includes, do not add a second.
- **DKIM** — add the CNAME/TXT records the provider shows you, then verify in the provider dashboard *and* in infyOutreach's DNS checker before sending.
- **DMARC** — TXT record at `_dmarc`: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`, watch the reports for 1–2 weeks, then move to `p=quarantine` and finally `p=reject`.

Send a test email to yourself and confirm SPF, DKIM and DMARC all show `pass` in the message headers before launching any campaign.

Use the exact SPF include and DKIM records Resend shows for your domain in its Domains page — Resend provisions DKIM for you; you only publish the records.

## Webhook

In Resend → Webhooks, add an endpoint:

```
https://your-domain/api/webhooks/resend
```

Subscribe to delivery, bounce and complaint events, and paste the webhook signing secret into infyOutreach's Resend settings so signatures (Svix) can be verified. Replace `your-domain` with your real infyOutreach domain.
