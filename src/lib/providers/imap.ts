/**
 * Minimal IMAP poller for custom SMTP/IMAP mailboxes: LOGIN, SELECT INBOX,
 * UID SEARCH SINCE cursor, FETCH headers + text for new messages.
 * Best-effort by design — failures return an empty event list and keep the
 * cursor, so a flaky mailbox never breaks the cron sweep.
 */
import type { InboundEvent } from "./types";

interface ImapConfig {
  host: string;
  port: number;
  username: string;
  password: string;
}

export async function pollImap(
  config: ImapConfig,
  cursor: string,
): Promise<{ events: InboundEvent[]; cursor: string }> {
  // The IMAP conversation reuses the SMTP client's socket machinery via a
  // dynamic import to avoid a static cycle.
  const { createRequire } = await import("node:module");
  const req = createRequire(process.cwd() + "/package.json");
  const tls = req("node:tls") as typeof import("node:tls");

  return new Promise((resolve) => {
    const events: InboundEvent[] = [];
    let lastUid = Number(cursor || 0);
    const socket = tls.connect({ host: config.host, port: config.port, servername: config.host });
    let buffer = "";
    let tagCounter = 0;
    const pending = new Map<string, (lines: string[]) => void>();
    let collected: string[] = [];

    const fail = () => resolve({ events, cursor: String(lastUid || cursor || "") });
    socket.once("error", fail);
    socket.setTimeout(20_000, fail);

    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      let idx: number;
      while ((idx = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        collected.push(line);
        const m = line.match(/^(\w+) (OK|NO|BAD)/);
        if (m && pending.has(m[1])) {
          const done = pending.get(m[1]) as (lines: string[]) => void;
          pending.delete(m[1]);
          const lines = collected;
          collected = [];
          done(lines);
        }
      }
    });

    function command(cmd: string): Promise<string[]> {
      const tag = `A${++tagCounter}`;
      return new Promise((res) => {
        pending.set(tag, res);
        socket.write(`${tag} ${cmd}\r\n`);
      });
    }

    void (async () => {
      try {
        // Greeting arrives untagged; wait briefly for it.
        await new Promise((r) => setTimeout(r, 400));
        collected = [];
        await command(`LOGIN "${config.username.replace(/"/g, "")}" "${config.password.replace(/"/g, "")}"`);
        await command("SELECT INBOX");
        const search = await command(`UID SEARCH UID ${lastUid + 1}:*`);
        const searchLine = search.find((l) => l.startsWith("* SEARCH")) ?? "";
        const uids = (searchLine.replace("* SEARCH", "").trim().split(/\s+/).filter(Boolean) ?? [])
          .map(Number)
          .filter((n) => n > lastUid)
          .slice(0, 25);
        for (const uidValue of uids) {
          const fetched = await command(
            `UID FETCH ${uidValue} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT MESSAGE-ID)] BODY.PEEK[TEXT])`,
          );
          const text = fetched.join("\n");
          const from = /From:\s*(.+)/i.exec(text)?.[1] ?? "";
          const emailMatch = from.match(/<([^>]+)>/) ?? from.match(/([^\s]+@[^\s]+)/);
          const subject = /Subject:\s*(.+)/i.exec(text)?.[1]?.trim() ?? "";
          const messageId = /Message-ID:\s*(.+)/i.exec(text)?.[1]?.trim() ?? "";
          const body = text.split(/\r?\n\r?\n/).slice(1).join("\n").slice(0, 4000);
          events.push({
            kind: "reply",
            email: emailMatch?.[1] ?? from,
            subject,
            bodyText: body,
            messageId,
          });
          lastUid = Math.max(lastUid, uidValue);
        }
        await command("LOGOUT");
        socket.end();
        resolve({ events, cursor: String(lastUid || cursor || "") });
      } catch {
        fail();
      }
    })();
  });
}
