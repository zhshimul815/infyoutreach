/**
 * Queue + cron orchestration for the Worker entry.
 * The D1 `send_jobs` table is the source of truth; Cloudflare Queues are a
 * wake-up mechanism — every consumer simply runs the due-job processor, so
 * behaviour is identical under wrangler, OpenNext preview and local Node.
 */
import type { Db } from "./db";
import { dbFromBinding, q, run } from "./db";
import { processDueJobs, scheduleDueFollowUps } from "./engine";
import { pollMailbox, getRuntimeEnv, type RuntimeEnv } from "./providers/index";
import { ingestInboundEvent } from "./inbox";
import { runLinkMonitoring } from "./links";
import { runWarmupTick } from "./warmup";
import { autoPauseRiskySenders } from "./health";
import type { MailboxRow } from "./rows";

export interface WorkerEnv extends RuntimeEnv {
  DB: Db;
  SEND_QUEUE?: { send: (body: unknown) => Promise<void> };
}

export interface QueueJobMessage {
  kind: "tick" | "link-check" | "poll";
  linkId?: string;
  mailboxId?: string;
}

export async function runTick(env: WorkerEnv): Promise<{ followUps: number; processed: number }> {
  const db = dbFromBinding(env.DB);
  const followUps = await scheduleDueFollowUps(db);
  const result = await processDueJobs(db, env, { limit: 50 });
  return { followUps, processed: result.processed };
}

export async function pollAllMailboxes(env: WorkerEnv): Promise<number> {
  const db = dbFromBinding(env.DB);
  const mailboxes = await q<MailboxRow>(db, "SELECT * FROM mailboxes WHERE status = 'active' AND kind IN ('gmail','outlook','smtp')");
  let events = 0;
  for (const mailbox of mailboxes) {
    try {
      const { events: incoming, cursor } = await pollMailbox(db, mailbox, env);
      for (const event of incoming) {
        await ingestInboundEvent(db, mailbox.id, event);
        events++;
      }
      if (cursor && cursor !== mailbox.poll_cursor) {
        await run(db, "UPDATE mailboxes SET poll_cursor = ? WHERE id = ?", cursor, mailbox.id);
      }
    } catch {
      /* one bad mailbox never breaks the sweep */
    }
  }
  return events;
}

export async function handleQueueBatch(
  env: WorkerEnv,
  messages: Array<{ body: QueueJobMessage; ack: () => void; retry: () => void }>,
): Promise<void> {
  for (const message of messages) {
    try {
      if (message.body.kind === "poll" && message.body.mailboxId) {
        const db = dbFromBinding(env.DB);
        const mailbox = await (await import("./db")).q1<MailboxRow>(db, "SELECT * FROM mailboxes WHERE id = ?", message.body.mailboxId);
        if (mailbox) {
          const { events, cursor } = await pollMailbox(db, mailbox, env);
          for (const event of events) await ingestInboundEvent(db, mailbox.id, event);
          if (cursor) await run(db, "UPDATE mailboxes SET poll_cursor = ? WHERE id = ?", cursor, mailbox.id);
        }
      } else {
        await runTick(env);
      }
      message.ack();
    } catch {
      message.retry();
    }
  }
}

/** Cron entry: frequent crons run the send tick + polling; the daily cron adds link monitoring + session cleanup. */
export async function runCron(env: WorkerEnv, cron: string): Promise<void> {
  const db = dbFromBinding(env.DB);
  await runTick(env);
  await pollAllMailboxes(env);
  await runWarmupTick(db).catch(() => undefined);
  await autoPauseRiskySenders(db).catch(() => undefined);
  if (cron === "0 3 * * *") {
    await runLinkMonitoring(db);
    await run(db, "DELETE FROM sessions WHERE expires_at < ?", new Date().toISOString());
  }
}

export async function runtimeEnvFromBinding(env: WorkerEnv): Promise<RuntimeEnv> {
  void env;
  return getRuntimeEnv();
}

/**
 * Durable Object: per-mailbox send lock + counter (plan §3.1).
 * The DB counters in the send engine are authoritative; this DO serialises
 * concurrent send attempts for one mailbox when the binding is configured.
 */
export class MailboxLock {
  private state: { storage: { get: (k: string) => Promise<number | undefined>; put: (k: string, v: number) => Promise<void> } };
  constructor(state: { storage: { get: (k: string) => Promise<number | undefined>; put: (k: string, v: number) => Promise<void> } }) {
    this.state = state;
  }
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/increment") {
      const current = (await this.state.storage.get("sent")) ?? 0;
      await this.state.storage.put("sent", current + 1);
      return Response.json({ sent: current + 1 });
    }
    if (url.pathname === "/count") {
      return Response.json({ sent: (await this.state.storage.get("sent")) ?? 0 });
    }
    if (url.pathname === "/reset") {
      await this.state.storage.put("sent", 0);
      return Response.json({ sent: 0 });
    }
    return new Response("not found", { status: 404 });
  }
}
