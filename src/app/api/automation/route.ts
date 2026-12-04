import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";
import { findMcpTool } from "@/lib/mcp-tools";
/** Generic automation endpoint for n8n / Zapier / Make: POST {tool, arguments}
 *  with a Bearer API key. Every MCP tool is callable here, so any no-code
 *  tool that can make an HTTP request can drive the whole instance. */
export async function POST(request: Request) {
  const db = await getDb();
  if (!(await authenticateApiKey(db, request.headers.get("authorization")))) return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { tool?: string; arguments?: Record<string, unknown> };
  const t = findMcpTool(body.tool ?? "");
  if (!t) return NextResponse.json({ error: "unknown tool", tools: "GET /api/mcp for the list" }, { status: 400 });
  try { return NextResponse.json(await t.handler(db, body.arguments ?? {}) as Record<string, unknown>); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 400 }); }
}
