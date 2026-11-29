# Cloudflare Email Sending

Sends through Cloudflare's `send_email` binding, native to the same account infyOutreach already runs on. No external API key is needed.

## Get set up

1. Make sure the domain you will send from is on the same Cloudflare account and has **Cloudflare Email Routing / Email Sending** enabled for it in the Cloudflare dashboard.
2. Confirm `wrangler.toml` contains the send binding:

```toml
[[send_email]]
name = "EMAIL"
```

(If your generated `wrangler.toml` names the binding differently, match the name shown in Settings → Providers → Cloudflare Email in your deployment.)

## Enter it in infyOutreach

Settings → Providers → Cloudflare Email: pick the binding, set the from-name and from-address on your enabled domain, then **Test connection** (sends a test email). There is no key to paste — authorisation is the binding itself.

## DNS: SPF, DKIM, DMARC

Set these DNS records on the **sending domain** (use a secondary domain for cold outreach — see `docs/deliverability.md` — never your main domain):

- **SPF** — one TXT record at the root: `v=spf1 include:<provider-include> -all`. A domain may have only one SPF record; merge includes, do not add a second.
- **DKIM** — add the CNAME/TXT records the provider shows you, then verify in the provider dashboard *and* in infyOutreach's DNS checker before sending.
- **DMARC** — TXT record at `_dmarc`: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`, watch the reports for 1–2 weeks, then move to `p=quarantine` and finally `p=reject`.

Send a test email to yourself and confirm SPF, DKIM and DMARC all show `pass` in the message headers before launching any campaign.

Cloudflare's email setup adds/manages the required records for its sending service when you enable it on the domain — check the domain's DNS tab, confirm the SPF/DKIM records Cloudflare created are present (do not add a second SPF record), and add the DMARC record above if one is not already there.

## Webhooks / events

There is no external webhook to register: sends happen inside your Worker via the binding, and delivery outcomes are recorded by infyOutreach's own sending pipeline. Replies are handled by routing replies to a mailbox you poll (connect that mailbox via Gmail/Outlook/SMTP-IMAP so replies land in the unified inbox). The generic webhook pattern for providers that need one is `https://your-domain/api/webhooks/cloudflare-email`.

## Notes

- Respect Cloudflare's email-sending terms and limits for your plan, and the same deliverability rules as every other provider: secondary domain, ramp-up, caps. See `docs/deliverability.md`.
- Cloudflare Email Sending is a good fit for low-volume, opted-in and follow-up mail from your own domain. For cold outreach at any volume, a warmed mailbox provider is still the safer default.
