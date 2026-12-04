import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { authenticateApiKey } from "@/lib/auth";
import { projectReport } from "@/lib/reports";
export async function GET(request: Request, ctx: { params: Promise<{ projectId: string }> }) { const db = await getDb(); if (!(await authenticateApiKey(db, request.headers.get("authorization")))) return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 }); const { projectId } = await ctx.params; const report = await projectReport(db, projectId); if (!report) return NextResponse.json({ error: "project not found" }, { status: 404 }); return NextResponse.json({ report }); }
