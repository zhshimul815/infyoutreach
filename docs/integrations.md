# Integrations: n8n / Zapier / Make / MCP / SDKs / CLI

infyOutreach is automation-first: everything the dashboard can do is reachable
programmatically, with **no plan gates, no credits and no tool limits**.

## MCP server (in-worker)

- Endpoint: `POST /api/mcp` on your own instance (JSON-RPC 2.0, MCP
  `tools/list` + `tools/call`, `initialize`, `ping`).
- Auth: `Authorization: Bearer <redacted>` (create one in Settings → API Keys).
- Works with any MCP client (Claude Desktop/Code, Cursor, and other clients
  that support HTTP MCP servers) — point it at your instance URL with your key.
- The real, counted tool list is in `docs/FOXREACH-GAP-ANALYSIS.md` and is
  returned live by `tools/list`. We never advertise a tool count we do not ship.

Example:

```bash
curl -X POST https://your-instance/api/mcp \
  -H "Authorization: Bearer <your-api-key>" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Generic automation endpoint (n8n / Zapier / Make)

Any no-code tool that can make an HTTP request can drive the whole instance:

```http
POST /api/automation
Authorization: <redacted>
Content-Type: application/json

{"tool": "list_contacts", "arguments": {"query": "blog"}}
```

- **n8n:** use an HTTP Request node with that URL/body and a Header Auth
  credential (`Authorization: Bearer …`). Every MCP tool name works as `tool`.
- **Zapier:** use a Webhooks by Zapier → POST action with the same body and
  header. Outgoing events (reply, bounce, link won/lost, campaign finished)
  can trigger Zaps via the webhook subscriptions in Settings.
- **Make:** use an HTTP → Make a request module, same shape.

## SDKs

- TypeScript: `sdk/typescript/` — zero dependencies, REST + MCP wrappers.
- Python: `sdk/python/` — standard library only, REST + MCP wrappers.

## CLI

`cli/` — `infyoutreach campaigns | contacts | mailboxes | templates |
projects | mcp list | mcp <tool> [json] | call <tool> [json]`, configured with
`INFYOUTREACH_URL` and `INFYOUTREACH_API_KEY`.

## Outgoing webhooks

Unchanged from v1: register URLs in Settings → Webhooks; payloads are
HMAC-SHA256 signed (`X-InfyOutreach-Signature`). See `docs/api.md`.
