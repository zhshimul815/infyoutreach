/** v2 verification (not in run-all): fresh local DB + demo seed, exercises
 *  MCP tools, warmup, assistant draft flow (no-key degradation), Lead Finder
 *  and agency data. Run: INFYOUTREACH_DB_PATH=/tmp/x.db INFYOUTREACH_DEMO=1 npx tsx tests/v2-verify.ts */
import { writeFileSync } from "node:fs";
import { check, summary } from "./harness";
import { getDb, q } from "../src/lib/db";
import { createApiKey } from "../src/lib/auth";
import { MCP_TOOLS, findMcpTool } from "../src/lib/mcp-tools";
import { runWarmupTick, warmupSummary } from "../src/lib/warmup";
import { createDraftCampaignFromBrief, draftReplyToReviewQueue, answerQuestion } from "../src/lib/assistant";
import { searchOwnContacts } from "../src/lib/leadfinder";
async function main() {
  const db = await getDb();
  const users = await q(db, "SELECT id FROM users");
  check("demo seed created a user", users.length >= 1);
  check("MCP tools listed", MCP_TOOLS.length === 42, String(MCP_TOOLS.length));
  const list = await findMcpTool("list_contacts")!.handler(db, { query: "erin" });
  check("MCP list_contacts finds seeded contact", JSON.stringify(list).includes("editor@blogone.test"), JSON.stringify(list).slice(0, 200));
  const created = await findMcpTool("create_campaign")!.handler(db, { name: "v2 verify campaign" }) as { id: string };
  check("MCP create_campaign works", !!created.id);
  const summaryRes = await findMcpTool("instance_summary")!.handler(db, {}) as { summary: { contacts: number } };
  check("MCP instance_summary counts contacts", summaryRes.summary.contacts >= 3, JSON.stringify(summaryRes.summary));
  // Warmup: enable on all mailboxes, tick, events recorded
  await db.prepare("UPDATE mailboxes SET warmup_enabled = 1, status = 'active'").bind().run();
  const tick = await runWarmupTick(db);
  check("warmup tick recorded events", tick.events >= 1, JSON.stringify(tick));
  const ws = await warmupSummary(db);
  check("warmup summary counts events", ws.events >= 1, JSON.stringify(ws));
  // Assistant, no AI key in fresh demo DB: must degrade gracefully
  const answer = await answerQuestion(db, "how many contacts?");
  check("assistant no-key answer says AI is off / rule-based", answer.includes("No AI key configured"), answer.slice(0, 140));
  const draft = await createDraftCampaignFromBrief(db, "Pitch our guide to travel blogs");
  check("assistant creates a DRAFT campaign", !!draft.campaignId && draft.usedAi === false);
  const steps = await q(db, "SELECT id FROM campaign_steps WHERE campaign_id = ?", draft.campaignId);
  check("draft campaign has 2 steps", steps.length === 2, String(steps.length));
  const threads = await q<{ id: string }>(db, "SELECT id FROM threads LIMIT 1");
  if (threads.length) { const r = await draftReplyToReviewQueue(db, threads[0].id); check("assistant reply draft lands in review queue", !!r && r.queued === true, JSON.stringify(r)?.slice(0, 160)); }
  else check("assistant reply draft lands in review queue", false, "no seeded thread");
  // Lead Finder over own data
  const found = await searchOwnContacts(db, "blogone");
  check("Lead Finder searches own contacts", found.length >= 1, String(found.length));
  // Agency data: projects list via MCP
  const projects = await findMcpTool("list_projects")!.handler(db, {}) as { projects: unknown[] };
  check("agency/workspace list via MCP", projects.projects.length >= 1);
  // Tracking domain via MCP
  const td = await findMcpTool("add_tracking_domain")!.handler(db, { domain: "track.example.com" }) as { id: string };
  check("tracking domain added via MCP", !!td.id);
  // API key for the HTTP MCP check (parent verifies over HTTP)
  const key = await createApiKey(db, "v2-verify");
  writeFileSync("/tmp/infy-v2-key.txt", key.key);
  const { failed } = summary("v2-verify");
  process.exit(failed > 0 ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
