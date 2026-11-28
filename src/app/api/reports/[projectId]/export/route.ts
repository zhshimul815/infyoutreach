import { NextResponse } from "next/server";
import { getDb, q1 } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { buildPdf, funnelToCsv, projectReport, reportToPdfLines } from "@/lib/reports";

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const db = await getDb();
  const user = await getCurrentUser(db);
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const project = await q1<{ name: string }>(db, "SELECT name FROM projects WHERE id = ?", projectId);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  const format = new URL(request.url).searchParams.get("format") ?? "csv";
  const report = await projectReport(db, projectId);
  if (!report) return NextResponse.json({ error: "Report unavailable" }, { status: 404 });
  if (format === "pdf") {
    const pdf = buildPdf(`${project.name} — outreach report`, reportToPdfLines(report));
    return new Response(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${project.name.replace(/[^a-z0-9]+/gi, "-")}-report.pdf"`,
      },
    });
  }
  return new Response(funnelToCsv(report), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${project.name.replace(/[^a-z0-9]+/gi, "-")}-report.csv"`,
    },
  });
}
