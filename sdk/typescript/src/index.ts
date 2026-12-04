/** TypeScript SDK — wraps the infyOutreach REST API + MCP endpoint of YOUR instance. */
export class InfyOutreach {
  constructor(private baseUrl: string, private apiKey: string, private fetchFn: typeof fetch = fetch) { this.baseUrl = baseUrl.replace(/\/$/, ""); }
  private async req(path: string, init: RequestInit = {}) { const res = await this.fetchFn(`${this.baseUrl}${path}`, { ...init, headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json", ...(init.headers ?? {}) } }); if (!res.ok) throw new Error(`infyOutreach ${res.status}: ${await res.text()}`); return res.json(); }
  campaigns() { return this.req("/api/v1/campaigns"); }
  contacts(query = "") { return this.req(`/api/v1/contacts?q=${encodeURIComponent(query)}`); }
  createContact(body: Record<string, unknown>) { return this.req("/api/v1/contacts", { method: "POST", body: JSON.stringify(body) }); }
  prospects(body: Record<string, unknown>) { return this.req("/api/v1/prospects", { method: "POST", body: JSON.stringify(body) }); }
  discover(urls: string[]) { return this.req("/api/v1/discover", { method: "POST", body: JSON.stringify({ urls }) }); }
  mailboxes() { return this.req("/api/v1/mailboxes"); }
  templates() { return this.req("/api/v1/templates"); }
  createTemplate(body: Record<string, unknown>) { return this.req("/api/v1/templates", { method: "POST", body: JSON.stringify(body) }); }
  projects() { return this.req("/api/v1/projects"); }
  createProject(body: Record<string, unknown>) { return this.req("/api/v1/projects", { method: "POST", body: JSON.stringify(body) }); }
  report(projectId: string) { return this.req(`/api/v1/reports/${projectId}`); }
  automation(tool: string, args: Record<string, unknown> = {}) { return this.req("/api/automation", { method: "POST", body: JSON.stringify({ tool, arguments: args }) }); }
  async mcpTools() { const r = await this.req("/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }) as { result: { tools: unknown[] } }; return r.result.tools; }
  async mcpCall(name: string, args: Record<string, unknown> = {}) { const r = await this.req("/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }) as { result?: { structuredContent?: unknown }; error?: unknown }; if (r.error) throw new Error(JSON.stringify(r.error)); return r.result?.structuredContent; }
}
export default InfyOutreach;
