import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";
import { MCP_TOOLS, findMcpTool } from "@/lib/mcp-tools";

/** Hosted-in-worker MCP server (JSON-RPC 2.0 over HTTP).
 *  Auth: same Bearer infy_ API key as the REST API. Tools/list + tools/call. */
export async function POST(request: Request) {
  const db = await getDb();
  if (!(await authenticateApiKey(db, request.headers.get("authorization"))))
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Invalid or missing API key" } }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; method?: string; params?: { name?: string; arguments?: Record<string, unknown> } };
  const id = body.id ?? null;
  try {
    if (body.method === "initialize") return NextResponse.json({ jsonrpc: "2.0", id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "infyOutreach", version: "2.0.0" } } });
    if (body.method === "ping") return NextResponse.json({ jsonrpc: "2.0", id, result: {} });
    if (body.method === "tools/list") return NextResponse.json({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) } });
    if (body.method === "tools/call") {
      const t = findMcpTool(body.params?.name ?? "");
      if (!t) return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32602, message: "unknown tool" } });
      const result = await t.handler(db, body.params?.arguments ?? {});
      return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result } });
    }
    return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32601, message: "method not found" } });
  } catch (e) {
    return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: e instanceof Error ? e.message : "tool error" }], isError: true } });
  }
}
export async function GET() { return NextResponse.json({ name: "infyOutreach MCP", version: "2.0.0", tools: MCP_TOOLS.length, transport: "streamable-http JSON-RPC, POST with Bearer infy_ API key" }); }
