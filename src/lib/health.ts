import type { Db } from "./db";
import { nowIso, q, run } from "./db";
import { LIMITS } from "./config";
import type { MailboxRow } from "./rows";

export interface MailboxHealth { mailboxId: string; email: string; score: number; sent: number; bounces: number; complaints: number; bounceRatePct: number; complaintRatePct: number; risky: boolean; reasons: string[]; }
export function scoreMailbox(sent: number, bounces: number, complaints: number): { score: number; bounceRatePct: number; complaintRatePct: number; risky: boolean; reasons: string[] } {
  const bounceRatePct = sent > 0 ? (bounces / sent) * 100 : 0;
  const complaintRatePct = sent > 0 ? (complaints / sent) * 100 : 0;
  let score = 100; const reasons: string[] = [];
  if (bounceRatePct > 0) { score -= Math.min(60, bounceRatePct * 10); if (bounceRatePct >= LIMITS.bouncePauseThresholdPct) reasons.push(`bounce rate ${bounceRatePct.toFixed(1)}% >= ${LIMITS.bouncePauseThresholdPct}%`); }
  if (complaintRatePct > 0) { score -= Math.min(30, complaintRatePct * 50); if (complaintRatePct >= 0.1) reasons.push(`complaint rate ${complaintRatePct.toFixed(2)}% >= 0.1%`); }
  return { score: Math.max(0, Math.round(score)), bounceRatePct, complaintRatePct, risky: reasons.length > 0, reasons };
}
export async function mailboxHealth(db: Db): Promise<MailboxHealth[]> {
  const boxes = await q<MailboxRow & { sent_count?: number }>(db, `SELECT m.*, (SELECT COUNT(*) FROM messages msg WHERE msg.mailbox_id=m.id AND msg.direction='outbound' AND msg.status IN ('sent','delivered','bounced-hard','bounced-soft')) AS sent_count FROM mailboxes m ORDER BY m.created_at`);
  const out: MailboxHealth[] = [];
  for (const m of boxes) {
    const sent = Number(m.sent_count ?? 0);
    const s = scoreMailbox(sent, m.bounce_count ?? 0, m.complaint_count ?? 0);
    out.push({ mailboxId: m.id, email: m.email, sent, bounces: m.bounce_count ?? 0, complaints: m.complaint_count ?? 0, ...s });
  }
  return out;
}
export async function autoPauseRiskySenders(db: Db): Promise<string[]> {
  const health = await mailboxHealth(db); const paused: string[] = [];
  for (const h of health) if (h.risky) {
    await run(db, "UPDATE mailboxes SET status='paused', auto_paused_reason=?, health_score=?, health_note=? WHERE id=? AND status!='paused'", h.reasons.join("; "), h.score, h.reasons.join("; "), h.mailboxId);
    paused.push(h.mailboxId);
  } else {
    await run(db, "UPDATE mailboxes SET health_score=? WHERE id=?", h.score, h.mailboxId);
  }
  return paused;
}
export async function domainHealth(db: Db) {
  const rows = await q<{ domain: string; mailboxes: number; bounces: number; complaints: number }>(db, `SELECT substr(email, instr(email,'@')+1) AS domain, COUNT(*) AS mailboxes, COALESCE(SUM(bounce_count),0) AS bounces, COALESCE(SUM(complaint_count),0) AS complaints FROM mailboxes GROUP BY domain ORDER BY domain`);
  return rows.map(r => ({ ...r, risky: r.bounces >= 5 || r.complaints >= 1 }));
}
export { nowIso };
