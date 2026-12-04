#!/usr/bin/env node
/** infyOutreach CLI — wraps the REST API + MCP endpoint of your instance.
 *  Env: INFYOUTREACH_URL, INFYOUTREACH_API_KEY */
const base = (process.env.INFYOUTREACH_URL || "http://localhost:3000").replace(/\/$/, "");
const key = process.env.INFYOUTREACH_API_KEY || "";
async function req(path, init = {}) { const res = await fetch(`${base}${path}`, { ...init, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" } }); const text = await res.text(); if (!res.ok) { console.error(`HTTP ${res.status}: ${text}`); process.exit(1); } console.log(text); }
const [cmd, sub, ...rest] = process.argv.slice(2);
const jsonArg = () => { try { return rest.join(" ") ? JSON.parse(rest.join(" ")) : {}; } catch { console.error("Expected a JSON object argument"); process.exit(1); } };
if (cmd === "campaigns") await req("/api/v1/campaigns");
else if (cmd === "contacts") await req(`/api/v1/contacts?q=${encodeURIComponent(sub || "")}`);
else if (cmd === "mailboxes") await req("/api/v1/mailboxes");
else if (cmd === "templates") await req("/api/v1/templates");
else if (cmd === "projects") await req("/api/v1/projects");
else if (cmd === "mcp" && sub === "list") await req("/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
else if (cmd === "mcp" && sub) await req("/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: sub, arguments: jsonArg() } }) });
else if (cmd === "call" && sub) await req("/api/automation", { method: "POST", body: JSON.stringify({ tool: sub, arguments: jsonArg() }) });
else console.log("Usage: infyoutreach <campaigns|contacts [q]|mailboxes|templates|projects|mcp list|mcp <tool> [json]|call <tool> [json]>  (env INFYOUTREACH_URL, INFYOUTREACH_API_KEY)");
