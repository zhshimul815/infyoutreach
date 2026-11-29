import type { Db } from "./db";
import { q, q1 } from "./db";

export interface Funnel {
  leads: number;
  queued: number;
  sent: number;
  delivered: number;
  bouncedHard: number;
  bouncedSoft: number;
  opened: number;
  replied: number;
  positiveReplies: number;
  outcomes: number;
}

export async function campaignFunnel(db: Db, campaignId: string): Promise<Funnel> {
  const count = async (sql: string, ...p: unknown[]) => (await q1<{ n: number }>(db, sql, ...p))?.n ?? 0;
  return {
    leads: await count("SELECT COUNT(*) AS n FROM campaign_leads WHERE campaign_id = ?", campaignId),
    queued: await count("SELECT COUNT(*) AS n FROM send_jobs WHERE campaign_id = ? AND status IN ('pending','processing')", campaignId),
    sent: await count("SELECT COUNT(*) AS n FROM messages WHERE campaign_id = ? AND direction='outbound' AND status IN ('sent','delivered','bounced-hard','bounced-soft')", campaignId),
    delivered: await count("SELECT COUNT(*) AS n FROM messages WHERE campaign_id = ? AND direction='outbound' AND status = 'delivered'", campaignId),
    bouncedHard: await count("SELECT COUNT(*) AS n FROM messages WHERE campaign_id = ? AND direction='outbound' AND status = 'bounced-hard'", campaignId),
    bouncedSoft: await count("SELECT COUNT(*) AS n FROM messages WHERE campaign_id = ? AND direction='outbound' AND status = 'bounced-soft'", campaignId),
    opened: await count("SELECT COUNT(DISTINCT contact_id) AS n FROM message_events WHERE campaign_id = ? AND kind = 'open'", campaignId),
    replied: await count("SELECT COUNT(*) AS n FROM campaign_leads WHERE campaign_id = ? AND status IN ('replied','completed') AND outcome != ''", campaignId),
    positiveReplies: await count(
      "SELECT COUNT(*) AS n FROM messages WHERE campaign_id = ? AND direction='inbound' AND classification = 'interested'",
      campaignId,
    ),
    outcomes: await count(
      "SELECT COUNT(*) AS n FROM campaign_leads WHERE campaign_id = ? AND outcome IN ('link-live','won','published','live','agreed')",
      campaignId,
    ),
  };
}

export interface ProjectReport {
  project: { id: string; name: string; website: string; brand_name: string };
  campaigns: Array<{ id: string; name: string; type: string; funnel: Funnel }>;
  totals: Funnel;
  links: Array<{ live_url: string; target_page: string; anchor_text: string; status: string; dofollow: number | null }>;
  generatedAt: string;
}

export async function projectReport(db: Db, projectId: string): Promise<ProjectReport | null> {
  const project = await q1<{ id: string; name: string; website: string; brand_name: string }>(
    db,
    "SELECT * FROM projects WHERE id = ?",
    projectId,
  );
  if (!project) return null;
  const campaigns = await q<{ id: string; name: string; type: string }>(
    db,
    "SELECT * FROM campaigns WHERE project_id = ? ORDER BY created_at",
    projectId,
  );
  const withFunnels = [];
  const totals: Funnel = { leads: 0, queued: 0, sent: 0, delivered: 0, bouncedHard: 0, bouncedSoft: 0, opened: 0, replied: 0, positiveReplies: 0, outcomes: 0 };
  for (const c of campaigns) {
    const funnel = await campaignFunnel(db, c.id);
    withFunnels.push({ ...c, funnel });
    for (const k of Object.keys(totals) as Array<keyof Funnel>) totals[k] += funnel[k];
  }
  const links = await q<{ live_url: string; target_page: string; anchor_text: string; status: string; dofollow: number | null }>(
    db,
    "SELECT live_url, target_page, anchor_text, status, dofollow FROM links WHERE project_id = ? ORDER BY created_at",
    projectId,
  );
  return { project, campaigns: withFunnels, totals, links, generatedAt: new Date().toISOString() };
}

export function funnelToCsv(report: ProjectReport): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines: string[] = [];
  lines.push([esc("Campaign"), esc("Type"), esc("Leads"), esc("Sent"), esc("Delivered"), esc("Bounced (hard)"), esc("Bounced (soft)"), esc("Opened"), esc("Positive replies"), esc("Outcomes")].join(","));
  for (const c of report.campaigns) {
    lines.push([esc(c.name), esc(c.type), c.funnel.leads, c.funnel.sent, c.funnel.delivered, c.funnel.bouncedHard, c.funnel.bouncedSoft, c.funnel.opened, c.funnel.positiveReplies, c.funnel.outcomes].join(","));
  }
  lines.push("");
  lines.push([esc("Links"), esc("Live URL"), esc("Target page"), esc("Anchor"), esc("Status"), esc("Dofollow")].join(","));
  for (const l of report.links) {
    lines.push([esc(""), esc(l.live_url), esc(l.target_page), esc(l.anchor_text), esc(l.status), esc(l.dofollow === null ? "" : l.dofollow ? "yes" : "no")].join(","));
  }
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Minimal PDF writer (no dependencies): A4, Helvetica, text lines.   */
/* ------------------------------------------------------------------ */

function pdfEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function buildPdf(title: string, lines: string[]): Uint8Array {
  const pageLines = 46;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += pageLines) pages.push(lines.slice(i, i + pageLines));
  if (pages.length === 0) pages.push([]);

  const objects: string[] = [];
  const fontObj = 3;
  let nextObj = 4;
  const pageObjs: number[] = [];
  const contentObjs: number[] = [];
  for (let p = 0; p < pages.length; p++) {
    const contentNum = nextObj++;
    const pageNum = nextObj++;
    contentObjs.push(contentNum);
    pageObjs.push(pageNum);
    let stream = "BT /F1 16 Tf 48 800 Td ";
    stream += `(${pdfEscape(title)}) Tj ET\n`;
    stream += "BT /F1 10 Tf 48 776 Td 15 TL ";
    for (const line of pages[p]) stream += `(${pdfEscape(line.slice(0, 110))}) Tj T* `;
    stream += "ET";
    objects[contentNum] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageNum] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentNum} 0 R /Resources << /Font << /F1 ${fontObj} 0 R >> >> >>`;
  }
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageObjs.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjs.length} >>`;
  objects[fontObj] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  let out = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 1; i < objects.length; i++) {
    if (!objects[i]) continue;
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = out.length;
  const size = objects.length;
  out += `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let i = 1; i < size; i++) out += `${String(offsets[i] ?? 0).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new TextEncoder().encode(out);
}

export function reportToPdfLines(report: ProjectReport): string[] {
  const lines: string[] = [
    `Project: ${report.project.name}`,
    `Generated: ${report.generatedAt}`,
    "",
    `Totals — leads ${report.totals.leads}, sent ${report.totals.sent}, delivered ${report.totals.delivered}, bounced ${report.totals.bouncedHard + report.totals.bouncedSoft}, positive replies ${report.totals.positiveReplies}, outcomes ${report.totals.outcomes}`,
    "",
    "Campaigns:",
  ];
  for (const c of report.campaigns) {
    lines.push(`- ${c.name} (${c.type}): sent ${c.funnel.sent}, replies ${c.funnel.positiveReplies} positive, outcomes ${c.funnel.outcomes}`);
  }
  lines.push("", "Links:");
  for (const l of report.links) {
    lines.push(`- [${l.status}] ${l.live_url || l.target_page} — anchor "${l.anchor_text}"${l.dofollow === 0 ? " (nofollow)" : ""}`);
  }
  if (report.links.length === 0) lines.push("- none yet");
  return lines;
}
