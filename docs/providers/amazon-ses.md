# Amazon SES

Sends through your own AWS account via Amazon SES; events return via SNS.

> **⚠️ Terms warning:** Amazon SES / AWS acceptable-use terms prohibit unsolicited bulk/cold email. Sending cold outreach through SES risks suspension of **your** SES account (and review of your AWS account). Mailbox providers (Gmail, Outlook, SMTP) are the recommended outreach route. Use SES for opted-in or existing-relationship mail.

## Get the credentials

1. In the [AWS Console](https://console.aws.amazon.com/ses/), verify your sending domain (or email identity) in SES, in the region you will send from.
2. If the account is in the **SES sandbox**, request production access before sending to unverified recipients.
3. Create an IAM user/policy scoped to SES sending (`ses:SendEmail`, `ses:SendRawEmail`) for your identity/region only. Create an **access key** for that user and copy the Access Key ID and Secret Access Key.
4. (SMTP mode alternative: create SES SMTP credentials in the SES console instead.)

## Enter it in infyOutreach

Settings → Providers → Amazon SES: choose API or SMTP mode, enter region, Access Key ID + Secret (or SMTP credentials) and the verified from-address, then **Test connection**. Credentials are stored encrypted and never displayed again.

## DNS: SPF, DKIM, DMARC

Set these DNS records on the **sending domain** (use a secondary domain for cold outreach — see `docs/deliverability.md` — never your main domain):

- **SPF** — one TXT record at the root: `v=spf1 include:<provider-include> -all`. A domain may have only one SPF record; merge includes, do not add a second.
- **DKIM** — add the CNAME/TXT records the provider shows you, then verify in the provider dashboard *and* in infyOutreach's DNS checker before sending.
- **DMARC** — TXT record at `_dmarc`: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`, watch the reports for 1–2 weeks, then move to `p=quarantine` and finally `p=reject`.

Send a test email to yourself and confirm SPF, DKIM and DMARC all show `pass` in the message headers before launching any campaign.

Enable **Easy DKIM** in SES for the domain and publish the three CNAMEs SES gives you. For SPF, use a custom MAIL FROM domain in SES and publish the SPF record SES specifies (typically `v=spf1 include:amazonses.com -all` for the MAIL FROM domain).

## Webhook (SNS)

1. Create an SNS topic and subscribe it to SES event destinations (delivery, bounce, complaint) for your configuration set.
2. Add an HTTPS subscription pointing at:

```
https://your-domain/api/webhooks/amazon-ses
```

3. Confirm the subscription (infyOutreach handles the confirmation request) — SNS message signatures are verified on every event.
