"""Python SDK — wraps the infyOutreach REST API + MCP endpoint of YOUR instance. Stdlib only."""
import json, urllib.parse, urllib.request

class InfyOutreach:
    def __init__(self, base_url: str, api_key: str):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key

    def _req(self, path, method="GET", body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base_url + path, data=data, method=method,
            headers={"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req) as res:
            return json.loads(res.read().decode())

    def campaigns(self): return self._req("/api/v1/campaigns")
    def contacts(self, query=""): return self._req(f"/api/v1/contacts?q={urllib.parse.quote(query)}")
    def create_contact(self, **kw): return self._req("/api/v1/contacts", "POST", kw)
    def prospects(self, **kw): return self._req("/api/v1/prospects", "POST", kw)
    def discover(self, urls): return self._req("/api/v1/discover", "POST", {"urls": urls})
    def mailboxes(self): return self._req("/api/v1/mailboxes")
    def templates(self): return self._req("/api/v1/templates")
    def create_template(self, **kw): return self._req("/api/v1/templates", "POST", kw)
    def projects(self): return self._req("/api/v1/projects")
    def create_project(self, **kw): return self._req("/api/v1/projects", "POST", kw)
    def report(self, project_id): return self._req(f"/api/v1/reports/{project_id}")
    def automation(self, tool, **args): return self._req("/api/automation", "POST", {"tool": tool, "arguments": args})
    def mcp_tools(self): return self._req("/api/mcp", "POST", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})["result"]["tools"]
    def mcp_call(self, name, **args):
        r = self._req("/api/mcp", "POST", {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}})
        if "error" in r: raise RuntimeError(r["error"])
        return r["result"].get("structuredContent")
