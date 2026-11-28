import { NextResponse } from "next/server";
import { getDb, getSetting } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";
import { discoverUrl } from "@/lib/discovery";
import { LIMITS } from "@/lib/config";

/** Find prospects from up to 25 URLs the user supplies (plan §6.1). */
export async function POST(request: Request) {
  const db = await getDb();
  const user = await authenticateApiKey(db, request.headers.get("authorization"));
  if (!user) return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { urls?: string[] };
  const urls = (body.urls ?? []).filter((u) => typeof u === "string" && u.startsWith("http")).slice(0, LIMITS.maxDiscoveryUrlsPerRun);
  if (urls.length === 0) return NextResponse.json({ error: "Provide at least one http(s) URL" }, { status: 400 });
  void (await getSetting(db, "discovery_user_agent"));
  const prospects = [];
  for (const url of urls) {
    prospects.push(await discoverUrl(url));
  }
  return NextResponse.json({ prospects });
}
