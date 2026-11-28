/**
 * Fresh-database smoke test (plan §15): apply the real migrations to a fresh
 * SQLite file through the app's own local adapter, run the demo seed, then
 * exercise the core engine flows end-to-end with a stub sender:
 *   approve → enqueue → send (idempotent) → reply ingestion pauses sequence →
 *   suppression guard blocks re-send → link check flips a link live.
 * Run: npx tsx tests/d1-smoke.ts
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check, eq, summary } from "./harness";

async function main() {
  const dir = mkdtempSync(join(tmpdir(), "infyoutreach-smoke-"));
  process.env.INFYOUTREACH_DB_PATH = join(dir, "smoke.db");
  process.env.INFYOUTREACH_DEMO = "1";
  process.env.APP_SECRET = "smoke-test-secret";

  const { getDb, q, q1, run } = await import("../src/lib/db");
  const db = await getDb();

  // Migrations applied + demo seeded by the adapter itself.
  const tables = await q<{ name: string }>(db, "SELECT name FROM sqlite_master WHERE type = 'table'");
  check("migrations created campaigns table", tables.some((t) => t.name === "campaigns"));
  check("migrations created send_jobs table", tables.some((t) => t.name === "send_jobs"));
  const owner = await q1<{ email: string }>(db, "SELECT email FROM users LIMIT 1");
  eq("demo owner seeded", owner?.email, "demo@infyoutreach.local");
  const mailbox = await q1<{ id: string; kind: string }>(db, "SELECT * FROM mailboxes LIMIT 1");
  check("demo mailbox seeded", !!mailbox);
  const campaign = await q1<{ id: string }>(db, "SELECT * FROM campaigns LIMIT 1");
  check("demo campaign seeded", !!campaign);
  const leads = await q<{ id: string; status: string }>(db, "SELECT * FROM campaign_leads WHERE campaign_id = ?", campaign!.id);
  eq("3 demo leads in review", leads.length, 3);
  check("leads start in pending-review", leads.every((l) => l.status === "pending-review"));

  const { enqueueStep, processDueJobs, scheduleDueFollowUps } = await import("../src/lib/engine");
  const campaignRow = await q1(db, "SELECT * FROM campaigns WHERE id = ?", campaign!.id);
  const leadRow = await q1(db, "SELECT * FROM campaign_leads WHERE id = ?", leads[0].id);

  // Approve + enqueue step 0.
  await run(db, "UPDATE campaign_leads SET status = 'approved' WHERE id = ?", leads[0].id);
  const enq = await enqueueStep(db, campaignRow as never, leadRow as never, 0);
  check("step 0 enqueued", enq.enqueued, enq.reason);
  const enqAgain = await enqueueStep(db, campaignRow as never, leadRow as never, 0);
  check("idempotency: second enqueue is a no-op", !enqAgain.enqueued);
  const jobs = await q(db, "SELECT * FROM send_jobs WHERE campaign_lead_id = ?", leads[0].id);
  eq("exactly one send job exists", jobs.length, 1);

  // Process with a stub sender (no network): the engine must send + record.
  const sent: Array<{ to: string; subject: string }> = [];
  const stubSend = async (_mailbox: unknown, msg: { to: string; subject: string }) => {
    sent.push({ to: msg.to, subject: msg.subject });
    return { providerMessageId: "stub-msg-1", providerKind: "smtp" };
  };
  const { getRuntimeEnv } = await import("../src/lib/providers/index");
  const env = await getRuntimeEnv();
  const result = await processDueJobs(db, env, { sendFn: stubSend as never, limit: 10, at: new Date(Date.now() + 3600_000) });
  check("job processed", result.processed >= 1, JSON.stringify(result));
  eq("one email sent by stub", sent.length, 1);
  const message = await q1<{ id: string; status: string; provider_message_id: string }>(
    db,
    "SELECT * FROM messages WHERE campaign_lead_id = ? AND direction = 'outbound'",
    leads[0].id,
  );
  check("outbound message recorded as sent", message?.status === "sent", message?.status);
  const leadAfter = await q1<{ status: string; current_step: number }>(db, "SELECT * FROM campaign_leads WHERE id = ?", leads[0].id);
  check("lead advanced after send", leadAfter?.status === "active" || leadAfter?.status === "sent", leadAfter?.status);

  // Processing again must not resend (job done + idempotency).
  const result2 = await processDueJobs(db, env, { sendFn: stubSend as never, limit: 10, at: new Date(Date.now() + 3600_000) });
  eq("no resend on second pass", sent.length, 1);
  void result2;

  // Follow-up scheduling: the lead has a step 1 due in the future; force it due.
  await run(db, "UPDATE campaign_leads SET next_step_at = ? WHERE id = ?", new Date(Date.now() - 1000).toISOString(), leads[0].id);
  const scheduled = await scheduleDueFollowUps(db);
  check("follow-up scheduled for due lead", scheduled >= 1, `scheduled=${scheduled}`);

  // Reply ingestion: sequence must pause, thread created, classification set.
  const { ingestInboundEvent } = await import("../src/lib/inbox");
  await ingestInboundEvent(db, mailbox!.id, {
    kind: "reply",
    email: sent[0].to,
    subject: "Re: Broken link on your resources page",
    bodyText: "Thanks for flagging that — send me the link details and I will take a look.",
    messageId: "stub-reply-1",
  });
  const leadReplied = await q1<{ status: string }>(db, "SELECT * FROM campaign_leads WHERE id = ?", leads[0].id);
  eq("reply pauses the sequence", leadReplied?.status, "replied");
  const pendingJobs = await q(db, "SELECT * FROM send_jobs WHERE campaign_lead_id = ? AND status = 'pending'", leads[0].id);
  eq("pending follow-up jobs cancelled on reply", pendingJobs.length, 0);
  const thread = await q1<{ classification: string }>(db, "SELECT * FROM threads WHERE contact_id = (SELECT contact_id FROM campaign_leads WHERE id = ?)", leads[0].id);
  check("thread created from reply", !!thread);
  check("reply classified", ["interested", "needs-info"].includes(thread?.classification ?? ""), thread?.classification);

  // Suppression guard: suppress lead 2's contact, approve, enqueue must refuse.
  const lead2 = await q1<{ contact_id: string }>(db, "SELECT * FROM campaign_leads WHERE id = ?", leads[1].id);
  const contact2 = await q1<{ email: string }>(db, "SELECT email FROM contacts WHERE id = ?", lead2!.contact_id);
  const { suppressEmail, isSuppressed } = await import("../src/lib/engine");
  await suppressEmail(db, contact2!.email, "test suppression");
  check("suppression recorded", await isSuppressed(db, contact2!.email));
  const lead2Row = await q1(db, "SELECT * FROM campaign_leads WHERE id = ?", leads[1].id);
  const enqSuppressed = await enqueueStep(db, campaignRow as never, lead2Row as never, 0);
  check("suppressed contact cannot be enqueued", !enqSuppressed.enqueued, enqSuppressed.reason);

  // Link check: seeded 'agreed' link points at a local page; serve fixture HTML.
  const { checkLink } = await import("../src/lib/links");
  const link = await q1(db, "SELECT * FROM links LIMIT 1");
  check("demo link seeded", !!link);
  const asset = await q1<{ url: string }>(db, "SELECT url FROM project_assets WHERE id = ?", (link as { asset_id: string }).asset_id);
  const assetUrl = asset?.url ?? "";
  const fixtureFetch = async () =>
    new Response(`<html><body><a href="${assetUrl}">the guide</a></body></html>`, { status: 200 });
  const linkResult = await checkLink(db, link as never, fixtureFetch as never);
  check("link checker finds the link", linkResult.found, linkResult.note);
  const linkAfter = await q1<{ status: string }>(db, "SELECT status FROM links WHERE id = ?", (link as { id: string }).id);
  eq("link flips to live", linkAfter?.status, "live");

  rmSync(dir, { recursive: true, force: true });
  const { failed } = summary("d1-smoke");
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
