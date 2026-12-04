import { NextResponse } from "next/server";
import { getDb, q } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";
export async function GET(request: Request) { const db = await getDb(); if (!(await authenticateApiKey(db, request.headers.get("authorization")))) return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 }); return NextResponse.json({ mailboxes: await q(db, "SELECT id,label,email,kind,daily_cap,hourly_cap,status,warmup_enabled,health_score FROM mailboxes ORDER BY created_at") }); }
