import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAiConfig, testAiConnection, defaultModel, type AiConfig } from "@/lib/ai";
export async function POST(request: Request) {
  const db = await getDb();
  const user = await getCurrentUser(db);
  if (!user || user.role !== "owner") return NextResponse.json({ ok: false, error: "Owner sign-in required." }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { provider?: string; model?: string; baseUrl?: string; apiKey?: string };
  const saved = await getAiConfig(db);
  const config: AiConfig = {
    provider: b.provider || saved?.provider || "openai",
    model: (b.model || "").trim() || saved?.model || defaultModel(b.provider || "openai"),
    baseUrl: (b.baseUrl || "").trim() || saved?.baseUrl || "",
    apiKey: (b.apiKey || "").trim() || saved?.apiKey || "",
  };
  if (saved && b.provider === saved.provider && !(b.apiKey || "").trim()) config.apiKey = saved.apiKey;
  const result = await testAiConnection(config);
  return NextResponse.json(result);
}
