# REST API and Webhooks

## Authentication

infyOutreach's REST API uses **Bearer API keys**.

1. Create a key in **Settings → API Keys**. Keys are shown once — store yours in a password manager or your app's secret store.
2. Send it on every request:

```http
Authorization: Bearer <your-api-key>
```

Keys are scoped to your instance, stored hashed, and can be revoked instantly in Settings. A revoked key stops working immediately. Never put a key in a URL or commit one to source control.

Base URL: your instance, e.g. `https://your-domain/api/v1/...`

## Endpoints

### Contacts

```http
GET  /api/v1/contacts
POST /api/v1/contacts
```

- `GET` — list contacts. Query params: `project_id`, `search`, `page`, `per_page`. Returns contacts with email, name, website, custom fields, suppression status and last-contacted data.
- `POST` — create a contact. JSON body: `project_id`, `email` (required), `first_name`, `last_name`, `website`, plus any custom fields. Duplicates return the existing contact rather than creating a second record; suppressed addresses are flagged in the response.

Example:

```bash
curl -X POST https://your-domain/api/v1/contacts \
  -H "Authorization: Bearer <your-api-key>" \
  -H "Content-Type: application/json" \
  -d '{"project_id":"proj_123","email":"editor@example.com","first_name":"Alex","website":"https://example.com"}'
```

### Campaigns

```http
GET  /api/v1/campaigns
POST /api/v1/campaigns
```

- `GET` — list campaigns. Query params: `project_id`, `status`, `page`, `per_page`.
- `POST` — create a campaign (draft). JSON body: `project_id`, `type` (one of the 12 campaign types — see `docs/playbooks.md`), `name`, and template/sequence settings. Campaigns created via the API start as drafts; sending still goes through the queue, caps and — unless you explicitly disable it per campaign — the Review Queue.

### Prospects

```http
POST /api/v1/prospects
```

Add a prospect to an existing campaign. JSON body: `campaign_id`, `email`, and the campaign-type fields (e.g. `target_page`, `broken_url`, `replacement_page` for broken-link). The duplicate-outreach guard and suppression checks run on API-created prospects exactly as they do on CSV imports.

### Reports

```http
GET /api/v1/reports/:projectId
```

Returns the project report as JSON: sends, deliveries, bounces, replies by classification, links won, links live, links lost, for the requested date range (`from`, `to` query params). The same data powers the white-label PDF/CSV reports and share links in the UI.

## Errors

Standard HTTP status codes: `400` invalid input, `401` missing/invalid key, `403` key lacks access, `404` not found, `409` duplicate/suppressed conflict, `429` rate limited, `500` server error. Error bodies are JSON: `{"error": {"code": "...", "message": "..."}}`.

## Outgoing webhooks

Register webhook URLs in **Settings → Webhooks**, per event type. infyOutreach POSTs a JSON payload to your URL when the event happens:

| Event | Fires when |
|---|---|
| `reply.received` | A reply lands in the unified inbox (payload includes its classification) |
| `email.bounced` | A hard or soft bounce is recorded |
| `link.won` | A link is verified live for the first time |
| `link.lost` | Link monitoring finds a previously live link removed or changed |
| `campaign.finished` | A campaign's queue drains and its final step completes |

Payload shape:

```json
{
  "event": "link.won",
  "created_at": "2026-11-29T10:15:00Z",
  "data": { "project_id": "proj_123", "contact_id": "ct_456", "url": "https://example.com/post", "target_url": "https://yoursite.com/guide" }
}
```

### Verifying signatures

Every webhook request carries an HMAC-SHA256 signature of the raw request body, keyed with your webhook secret (shown when you create the webhook), in the header:

```http
X-InfyOutreach-Signature: sha256=<hex-digest>
```

Verify it before trusting a payload: compute HMAC-SHA256 over the **raw** body with your secret, compare in constant time, and reject mismatches. Failed deliveries retry with backoff; a URL that keeps failing is disabled and flagged in Settings.

---

## v2 additions

### MCP server

`POST /api/mcp` — JSON-RPC 2.0 (`initialize`, `ping`, `tools/list`,
`tools/call`), Bearer API-key auth, **42 tools**. `GET /api/mcp` returns the
tool count. See `docs/integrations.md`.

### Automation (n8n / Zapier / Make)

`POST /api/automation` with `{"tool": "<mcp tool name>", "arguments": {…}}`
and a Bearer API key calls any MCP tool over plain HTTP.

### New REST endpoints (v2)

```http
GET  /api/v1/mailboxes
GET  /api/v1/templates
POST /api/v1/templates
GET  /api/v1/projects
POST /api/v1/projects
GET  /api/v1/reports/:projectId
```

These return exactly the shapes described in their route handlers.
Note: campaign creation is available in the UI and via the MCP
`create_campaign` tool; `POST /api/v1/campaigns` was described in the v1
version of this document but was not implemented in v1 — this correction is
recorded in `docs/FOXREACH-GAP-ANALYSIS.md`.

### AI test connection

`POST /api/ai/test` (owner session, not an API key) tests the BYOK AI
configuration in Settings and returns the provider's real success sample or
error detail.
