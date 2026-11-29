# Installing infyOutreach

infyOutreach runs entirely on your own Cloudflare account: one Worker, one D1 database, one R2 bucket, five Queues, Cron Triggers, KV and Durable Objects. No VPS, no Docker.

## Prerequisites

- A Cloudflare account (free tier works — see "Workers Paid" below).
- Node.js 22 and npm.
- A domain on Cloudflare if you want a custom domain and your own tracking links (optional; the `workers.dev` URL works).

## 1. Install dependencies

```bash
npm install
```

## 2. Create the Cloudflare resources

The names below must match `wrangler.toml`. Create them exactly as shown:

```bash
npx wrangler d1 create infyoutreach-db
npx wrangler r2 bucket create infyoutreach-files
npx wrangler queues create infyoutreach-send
npx wrangler queues create infyoutreach-followup
npx wrangler queues create infyoutreach-links
npx wrangler queues create infyoutreach-inbox
npx wrangler queues create infyoutreach-dlq
```

What each one is for:

| Resource | Purpose |
|---|---|
| `infyoutreach-db` (D1) | Projects, contacts, campaigns, messages, links, reports metadata |
| `infyoutreach-files` (R2) | CSV imports/exports, attachments, generated PDF/CSV reports |
| `infyoutreach-send` | Outbound send jobs |
| `infyoutreach-followup` | Scheduled sequence follow-ups |
| `infyoutreach-links` | Link verification and monitoring checks |
| `infyoutreach-inbox` | Inbox polling and reply ingestion jobs |
| `infyoutreach-dlq` | Dead-letter queue — failed jobs land here and appear in the delivery report |

## 3. Wire up `wrangler.toml`

`wrangler d1 create` prints a `database_id`. Paste it into the `[[d1_databases]]` block in `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "infyoutreach-db"
database_id = "<paste the id wrangler printed>"
```

Check the queue, R2, KV and Durable Object bindings in `wrangler.toml` point at the resources you just created. Do not rename resources in one place only — `wrangler.toml`, this guide and the dashboard meters all use the same names.

## 4. Set the secrets

Two secrets are required. Neither is ever stored in D1 or shown in the UI.

```bash
npx wrangler secret put APP_SECRET
npx wrangler secret put SETUP_TOKEN
```

- `APP_SECRET` — a long random string (32+ characters; e.g. `openssl rand -hex 32`). It keys the AES-GCM encryption that protects stored provider credentials and API keys. **If you lose or rotate it, stored credentials cannot be decrypted** — keep a copy in your password manager.
- `SETUP_TOKEN` — a one-time bootstrap token of your choosing. You type it on the first-run screen to prove this instance is yours. After setup completes, change or delete it: `npx wrangler secret put SETUP_TOKEN` again with a new value, and the old one stops working.

Provider credentials (Gmail/Outlook OAuth tokens, SMTP passwords, API keys) are added later through Settings — never as Wrangler secrets and never in `wrangler.toml`.

## 5. Apply migrations and deploy

```bash
npx wrangler d1 migrations apply infyoutreach-db --remote
npm run deploy
```

## 6. First run — the setup token

1. Open your Worker URL (printed by the deploy, or your custom domain).
2. The first-run screen asks for your `SETUP_TOKEN`. Enter the exact value from step 4.
3. Create the owner account (email + password, then enable TOTP 2FA in Settings).
4. Name your instance, create your first project.
5. Connect your first mailbox/provider — follow the matching guide in `docs/providers/`. The wizard runs the SPF/DKIM/DMARC checker for your sending domain.
6. Send the wizard's test email and confirm it arrives before importing any leads.

If the setup screen does not appear, the instance was already initialised — sign in instead, or check that `SETUP_TOKEN` was set on the same Worker/environment you deployed.

## 7. Local development

```bash
npm install
npm run dev
```

For local secrets, copy the example env/wrangler vars file if one is present in the repo root and fill in local-only values. Local D1/R2/Queues are emulated by Wrangler; data created locally does not touch your production database.

## Workers Paid — when is it worth it?

The free tier is genuinely enough to start: Workers free allows 100k requests/day, D1 free 5M rows read / 100k written per day, Queues free ~10k operations/day. A solo user sending ~50 emails/day with follow-ups, inbox polling and link checks uses a small fraction.

Move to **Workers Paid ($5/mo)** when any of these become true:

- You send several hundred emails a day across many mailboxes and queue operations approach the free ceiling.
- The dashboard's free-tier meters warn consistently (not just on one import day).
- You need the higher Durable Object / Cron headroom for large link-monitoring sweeps.

The dashboard meters warn *before* a limit is hit. Upgrading changes no code — it is an account-level plan change in Cloudflare.

## Next steps

- `docs/deliverability.md` — set up SPF/DKIM/DMARC and a ramp-up ladder **before** your first campaign.
- `docs/providers/` — connect each provider correctly.
- `docs/playbooks.md` — pick a campaign type and follow its playbook.
