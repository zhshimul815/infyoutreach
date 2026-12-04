import type { Db } from "./db";
import { nowIso, q1, run, uid } from "./db";
import { getAiConfig, aiComplete } from "./ai";
import { getSetting } from "./db";
import { classifyReply } from "./inbox";
import { aiClassifyReply } from "./ai";
import { mailboxHealth } from "./health";

/** Fenn-style assistant, BYOK, no credits. Every AI path degrades to a
 *  deterministic rule-based answer when no AI key is configured. Drafts are
 *  never sent automatically: they are written as pending-review leads. */
export async function liveDataSummary(db: Db) {
  const n = async (sql: string) => (await q1<{ n: number }>(db, sql))?.n ?? 0;
  return {
    contacts: await n("SELECT COUNT(*) AS n FROM contacts"),
    campaigns: await n("SELECT COUNT(*) AS n FROM campaigns"),
    activeCampaigns: await n("SELECT COUNT(*) AS n FROM campaigns WHERE status IN ('sending','scheduled')"),
    mailboxes: await n("SELECT COUNT(*) AS n FROM mailboxes"),
    sent: await n("SELECT COUNT(*) AS n FROM messages WHERE direction='outbound' AND status IN ('sent','delivered')"),
    replies: await n("SELECT COUNT(*) AS n FROM messages WHERE direction='inbound'"),
    interestedReplies: await n("SELECT COUNT(*) AS n FROM messages WHERE direction='inbound' AND classification='interested'"),
    pendingReview: await n("SELECT COUNT(*) AS n FROM campaign_leads WHERE status='pending-review'"),
    linksLive: await n("SELECT COUNT(*) AS n FROM links WHERE status='live'"),
    projects: await n("SELECT COUNT(*) AS n FROM projects"),
  };
}
export async function answerQuestion(db: Db, question: string): Promise<string> {
  const s = await liveDataSummary(db);
  const cfg = await getAiConfig(db);
  if (cfg) {
    const out = await aiComplete(cfg, `Answer using only this live data from the user's outreach instance: ${JSON.stringify(s)}\n\nQuestion: ${question}`);
    if (out) return out;
  }
  return `From your live data: ${s.contacts} contacts, ${s.campaigns} campaigns (${s.activeCampaigns} active), ${s.mailboxes} mailboxes, ${s.sent} emails sent, ${s.replies} replies (${s.interestedReplies} interested), ${s.pendingReview} leads waiting in the review queue, ${s.linksLive} links live, across ${s.projects} projects/workspaces. (No AI key configured, so this is the built-in summary — add a BYOK key in Settings for free-form answers.)`;
}
export async function planCampaign(db: Db, prompt: string) {
  const s = await liveDataSummary(db);
  const cfg = await getAiConfig(db);
  let plan = `Plan for "${prompt}": 1) Pick/create a project (workspace). 2) Build a list in Lead Finder or import contacts (${s.contacts} already in the instance). 3) Verify contacts (built-in, free). 4) Create a campaign from a template pack, enable warmup/ramp-up, set mailbox rotation. 5) Send drafts through the review queue — nothing sends without approval. 6) Watch Deliverability for bounce risk and the unified inbox for replies.`;
  if (cfg) { const out = await aiComplete(cfg, `Write a concise cold outreach campaign plan. Context: ${JSON.stringify(s)}\nRequest: ${prompt}`); if (out) plan = out; }
  return { plan, usedAi: !!cfg };
}
export async function flagRiskySenders(db: Db) { return mailboxHealth(db).then(h => h.filter(x => x.risky)); }
export async function draftReplyForThread(db: Db, threadId: string, instruction = ""): Promise<{ draft: string; usedAi: boolean } | null> {
  const thread = await q1<{ id: string; subject: string; contact_id: string | null }>(db, "SELECT * FROM threads WHERE id=?", threadId);
  if (!thread) return null;
  const last = await q1<{ body_text: string; from_email: string }>(db, "SELECT * FROM messages WHERE thread_key=(SELECT thread_key FROM threads WHERE id=?) AND direction='inbound' ORDER BY created_at DESC LIMIT 1", threadId);
  const fallback = `Hi — thanks for your reply${last ? ` about "${thread.subject}"` : ""}. Appreciate you getting back to me. I'll follow up with the details you asked for shortly.`;
  const cfg = await getAiConfig(db);
  if (cfg && last) { const out = await aiComplete(cfg, `Draft a short, honest reply to this email. ${instruction}\nSubject: ${thread.subject}\nTheir message: ${last.body_text.slice(0,1500)}`); if (out) return { draft: out, usedAi: true }; }
  return { draft: fallback, usedAi: false };
}
export async function logAssistantRequest(db: Db, userId: string | null, kind: string, prompt: string, result: string) {
  await run(db, "INSERT INTO assistant_requests (id,user_id,kind,prompt,result,status,created_at) VALUES (?,?,?,?,?,'done',?)", uid("asr"), userId, kind, prompt.slice(0,2000), result.slice(0,4000), nowIso());
}

/** Create a DRAFT campaign + 2 steps from a plain-language brief. Nothing sends. */
export async function createDraftCampaignFromBrief(db: Db, brief: string, projectId?: string): Promise<{ campaignId: string; usedAi: boolean }> {
  const cfg = await getAiConfig(db);
  let subject = `Introduction — ${brief.slice(0, 60)}`;
  let body = `Hi {{firstName}},\n\n${brief}\n\nWould you be open to a short look?\n\nThanks`;
  let follow = "Hi {{firstName}} — just floating this back up. Happy to send details if useful.";
  if (cfg) {
    const out = await aiComplete(cfg, `Write a cold outreach email for this brief. Return JSON only: {"subject":"...","body":"...","followup":"..."}. Use {{firstName}} for the recipient first name. Plain, honest, no hype.\nBrief: ${brief}`);
    try { const j = JSON.parse(out ?? "{}") as { subject?: string; body?: string; followup?: string }; if (j.subject) subject = j.subject; if (j.body) body = j.body; if (j.followup) follow = j.followup; } catch { /* keep fallback */ }
  }
  const campaignId = uid("cmp");
  await run(db, "INSERT INTO campaigns (id,project_id,name,type,status,created_by,created_at,updated_at) VALUES (?,?,?, 'custom','draft',NULL,?,?)", campaignId, projectId ?? null, brief.slice(0, 80) || "Assistant campaign", nowIso(), nowIso());
  await run(db, "INSERT INTO campaign_steps (id,campaign_id,position,kind,subject,body,delay_business_days,condition,created_at) VALUES (?,?,0,'email',?,?,0,'no-reply',?)", uid("stp"), campaignId, subject, body, nowIso());
  await run(db, "INSERT INTO campaign_steps (id,campaign_id,position,kind,subject,body,delay_business_days,condition,created_at) VALUES (?,?,1,'email',?,?,3,'no-reply',?)", uid("stp"), campaignId, `Re: ${subject}`, follow, nowIso());
  return { campaignId, usedAi: !!cfg };
}
/** Draft a reply and land it in the human review queue (pending-review lead
 *  personal_body) — never auto-sent. Returns false when the thread has no
 *  campaign/contact to attach a review item to. */
export async function draftReplyToReviewQueue(db: Db, threadId: string, instruction = ""): Promise<{ queued: boolean; draft: string; usedAi: boolean } | null> {
  const r = await draftReplyForThread(db, threadId, instruction);
  if (!r) return null;
  const thread = await q1<{ campaign_id: string | null; contact_id: string | null }>(db, "SELECT campaign_id, contact_id FROM threads WHERE id=?", threadId);
  if (!thread?.campaign_id || !thread.contact_id) return { queued: false, draft: r.draft, usedAi: r.usedAi };
  const lead = await q1<{ id: string }>(db, "SELECT id FROM campaign_leads WHERE campaign_id=? AND contact_id=?", thread.campaign_id, thread.contact_id);
  if (lead) await run(db, "UPDATE campaign_leads SET personal_body=?, status='pending-review', updated_at=? WHERE id=?", r.draft, nowIso(), lead.id);
  else await run(db, "INSERT INTO campaign_leads (id,campaign_id,contact_id,status,personal_body,created_at,updated_at) VALUES (?,?,?,'pending-review',?,?,?)", uid("led"), thread.campaign_id, thread.contact_id, r.draft, nowIso(), nowIso());
  return { queued: true, draft: r.draft, usedAi: r.usedAi };
}

/** Reply classification mode (per instance/workspace setting
 *  `ai_classification_mode`): "rules" (default, transparent) or "ai"
 *  (BYOK upgrade, falls back to rules when no key / AI fails). */
export async function classifyReplyWithMode(db: Db, subject: string, body: string) {
  const mode = await getSetting(db, "ai_classification_mode", "rules");
  if (mode === "ai") { const cfg = await getAiConfig(db); if (cfg) { const label = await aiClassifyReply(cfg, subject, body); if (label) return { label, source: "ai" as const }; } }
  return { label: classifyReply(subject, body), source: "rules" as const };
}
