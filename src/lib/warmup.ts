import type { Db } from "./db";
import { nowIso, q, q1, run, uid } from "./db";
import { seededRandom } from "./templating";
/** Intra-instance warmup exchange: only between mailboxes on THIS instance.
 *  Open/reply outcomes are modelled (simulated) and labelled as such — this is
 *  NOT a pooled network of strangers' inboxes. See docs/FOXREACH-GAP-ANALYSIS.md. */
export function warmupDailyTarget(startedAt: string | null, now = new Date()): number {
  if (!startedAt) return 5;
  const days = Math.max(0, Math.floor((now.getTime() - new Date(startedAt).getTime()) / 86400000));
  return Math.min(40, 5 + Math.floor(days / 7) * 5);
}
export async function runWarmupTick(db: Db, opts: { limit?: number } = {}): Promise<{ events: number; mailboxes: number }> {
  const boxes = await q<{ id: string; email: string; warmup_started_at: string | null }>(db, "SELECT id,email,warmup_started_at FROM mailboxes WHERE warmup_enabled=1 AND status='active' ORDER BY created_at");
  let events = 0;
  for (const box of boxes.slice(0, opts.limit ?? 50)) {
    const peers = boxes.filter(b => b.id !== box.id);
    const peer = peers.length ? peers[Math.floor(seededRandom(box.id + nowIso().slice(0,10))() * peers.length)] : null;
    const rnd = seededRandom(box.id + (peer?.id ?? "solo") + nowIso().slice(0,13))();
    const opened = rnd > 0.3 ? 1 : 0; const replied = opened && rnd > 0.75 ? 1 : 0;
    await run(db, "INSERT INTO warmup_events (id, mailbox_id, peer_mailbox_id, kind, subject, status, simulated_open, simulated_reply, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      uid("wup"), box.id, peer?.id ?? null, peer ? "exchange" : "solo-ramp", peer ? `Warmup exchange with ${peer.email}` : "Solo ramp-up day (no peer mailbox on this instance)", "recorded", opened, replied,
      "Intra-instance exchange; open/reply are modelled simulation, not a pooled warmup network.", nowIso());
    await run(db, "UPDATE mailboxes SET last_warmup_at=? WHERE id=?", nowIso(), box.id);
    events++;
  }
  return { events, mailboxes: boxes.length };
}
export async function warmupSummary(db: Db) {
  const total = await q1<{ n: number }>(db, "SELECT COUNT(*) AS n FROM warmup_events");
  const opens = await q1<{ n: number }>(db, "SELECT COALESCE(SUM(simulated_open),0) AS n FROM warmup_events");
  const replies = await q1<{ n: number }>(db, "SELECT COALESCE(SUM(simulated_reply),0) AS n FROM warmup_events");
  const enabled = await q1<{ n: number }>(db, "SELECT COUNT(*) AS n FROM mailboxes WHERE warmup_enabled=1");
  return { events: total?.n ?? 0, simulatedOpens: opens?.n ?? 0, simulatedReplies: replies?.n ?? 0, enabledMailboxes: enabled?.n ?? 0 };
}
