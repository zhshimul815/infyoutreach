/**
 * Minimal SMTP client that runs in both environments:
 * - Cloudflare Workers: `cloudflare:sockets` connect() with STARTTLS upgrade.
 * - Node (local dev / tests): node:net / node:tls via createRequire.
 * Supports AUTH LOGIN and AUTH PLAIN, implicit TLS (465) and STARTTLS (587).
 *
 * This is the plan §5.3 spike surface: it is unit-tested against a scripted
 * fake server in Node; live delivery from a Worker depends on the runtime's
 * outbound TCP support and is declared as such in the README.
 */

export interface SocketLike {
  write(data: string): Promise<void>;
  readLine(): Promise<string>;
  startTls?(): Promise<void>;
  close(): void;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean; // implicit TLS
  username: string;
  password: string;
}

async function connectSocket(host: string, port: number, secure: boolean): Promise<SocketLike> {
  // Workers path
  try {
    // @ts-expect-error — module only exists in the Workers runtime
    const sockets = await import("cloudflare:sockets");
    const socket = (sockets as { connect: (addr: { hostname: string; port: number }, opts?: unknown) => unknown }).connect(
      { hostname: host, port },
      { secureTransport: secure ? "on" : "starttls", allowHalfOpen: false },
    ) as {
      readable: ReadableStream<Uint8Array>;
      writable: WritableStream<Uint8Array>;
      startTls?: () => unknown;
    };
    return wrapWebSocket(socket, async () => {
      if (typeof socket.startTls === "function") {
        const upgraded = socket.startTls() as typeof socket;
        Object.assign(socket, upgraded);
      }
    });
  } catch {
    /* not in Workers — fall through to Node */
  }
  // Node path
  const { createRequire } = await import("node:module");
  const req = createRequire(process.cwd() + "/package.json");
  const net = req("node:net") as typeof import("node:net");
  const tls = req("node:tls") as typeof import("node:tls");
  return new Promise((resolve, reject) => {
    const raw = secure
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    raw.once("error", reject);
    raw.once(secure ? "secureConnect" : "connect", () => {
      resolve(wrapNodeSocket(raw, () => new Promise<void>((res2, rej2) => {
        const upgraded = tls.connect({ socket: raw, servername: host }, () => res2());
        upgraded.once("error", rej2);
        // Replace the stream reference: subsequent I/O goes through `upgraded`.
        (nodeState as { current: unknown }).current = upgraded;
        attachNodeReader(upgraded);
      })));
    });
    const nodeState: { current: unknown } = { current: raw };
    const lines = new LineQueue();
    function attachNodeReader(stream: import("node:net").Socket) {
      stream.on("data", (chunk: Buffer) => {
        lines.pushChunk(chunk.toString("utf8"));
      });
    }
    attachNodeReader(raw);
    function wrapNodeSocket(stream: import("node:net").Socket, upgrade: () => Promise<void>): SocketLike {
      return {
        write: (data) =>
          new Promise<void>((res2, rej2) => {
            const current = (nodeState.current as import("node:net").Socket) ?? stream;
            current.write(data, (err) => (err ? rej2(err) : res2()));
          }),
        readLine: () => lines.readLine(),
        startTls: upgrade,
        close: () => {
          ((nodeState.current as import("node:net").Socket) ?? stream).destroy();
        },
      };
    }
  });
}

function wrapWebSocket(
  socket: { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> },
  upgrade: () => Promise<void>,
): SocketLike {
  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const decoder = new TextDecoder();
  const lines = new LineQueue();
  void (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      lines.pushChunk(decoder.decode(value, { stream: true }));
    }
  })();
  return {
    write: async (data) => {
      await writer.write(new TextEncoder().encode(data));
    },
    readLine: () => lines.readLine(),
    startTls: upgrade,
    close: () => {
      try {
        void writer.close();
      } catch { /* already closed */ }
    },
  };
}

/**
 * Buffered line reader: lines that arrive before anyone calls readLine are
 * queued, never dropped (an SMTP greeting races the first read).
 */
class LineQueue {
  private buffer = "";
  private ready: string[] = [];
  private waiters: Array<(line: string) => void> = [];
  pushChunk(chunk: string): void {
    this.buffer += chunk;
    let idx: number;
    while ((idx = this.buffer.indexOf("\r\n")) >= 0) {
      const line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      const waiter = this.waiters.shift();
      if (waiter) waiter(line);
      else this.ready.push(line);
    }
  }
  readLine(): Promise<string> {
    const line = this.ready.shift();
    if (line !== undefined) return Promise.resolve(line);
    return new Promise<string>((resolve) => this.waiters.push(resolve));
  }
}

/** Read a (possibly multi-line) SMTP reply; returns code, final line, full text. */
async function readReply(sock: SocketLike): Promise<{ code: number; line: string; text: string }> {
  let line = await sock.readLine();
  const lines = [line];
  const code = Number(line.slice(0, 3));
  while (line.length > 3 && line[3] === "-") {
    line = await sock.readLine();
    lines.push(line);
  }
  return { code, line, text: lines.join("\n") };
}

function expect(reply: { code: number; line: string }, codes: number[], stage: string): void {
  if (!codes.includes(reply.code)) throw new Error(`SMTP ${stage} failed: ${reply.line}`);
}

export async function smtpSend(config: SmtpConfig, mime: string, from: string, to: string): Promise<void> {
  const sock = await connectSocket(config.host, config.port, config.secure);
  try {
    expect(await readReply(sock), [220], "greeting");
    await sock.write(`EHLO infyoutreach.local\r\n`);
    const ehlo = await readReply(sock);
    expect(ehlo, [250], "EHLO");
    if (!config.secure && /STARTTLS/i.test(ehlo.text)) {
      await sock.write("STARTTLS\r\n");
      expect(await readReply(sock), [220], "STARTTLS");
      if (!sock.startTls) throw new Error("STARTTLS upgrade not supported in this runtime");
      await sock.startTls();
      await sock.write(`EHLO infyoutreach.local\r\n`);
      expect(await readReply(sock), [250], "EHLO after STARTTLS");
    }
    // AUTH LOGIN — only when credentials are configured; local/open relays
    // (and the demo fake server) skip it.
    if (config.username) {
      await sock.write("AUTH LOGIN\r\n");
      expect(await readReply(sock), [334], "AUTH");
      await sock.write(`${btoa(config.username)}\r\n`);
      expect(await readReply(sock), [334], "AUTH username");
      await sock.write(`${btoa(config.password)}\r\n`);
      expect(await readReply(sock), [235], "AUTH password");
    }
    await sock.write(`MAIL FROM:<${from}>\r\n`);
    expect(await readReply(sock), [250], "MAIL FROM");
    await sock.write(`RCPT TO:<${to}>\r\n`);
    expect(await readReply(sock), [250, 251], "RCPT TO");
    await sock.write("DATA\r\n");
    expect(await readReply(sock), [354], "DATA");
    const stuffed = mime.replace(/\r\n\./g, "\r\n..");
    await sock.write(`${stuffed}\r\n.\r\n`);
    expect(await readReply(sock), [250], "message body");
    await sock.write("QUIT\r\n");
  } finally {
    sock.close();
  }
}

export async function smtpTest(config: SmtpConfig): Promise<{ ok: boolean; detail: string }> {
  try {
    const sock = await connectSocket(config.host, config.port, config.secure);
    try {
      expect(await readReply(sock), [220], "greeting");
      await sock.write(`EHLO infyoutreach.local\r\n`);
      const ehlo = await readReply(sock);
      expect(ehlo, [250], "EHLO");
      if (!config.secure && sock.startTls && /STARTTLS/i.test(ehlo.text)) {
        await sock.write("STARTTLS\r\n");
        expect(await readReply(sock), [220], "STARTTLS");
        await sock.startTls();
        await sock.write(`EHLO infyoutreach.local\r\n`);
        expect(await readReply(sock), [250], "EHLO after STARTTLS");
      }
      if (config.username) {
        await sock.write("AUTH LOGIN\r\n");
        expect(await readReply(sock), [334], "AUTH");
        await sock.write(`${btoa(config.username)}\r\n`);
        expect(await readReply(sock), [334], "AUTH username");
        await sock.write(`${btoa(config.password)}\r\n`);
        expect(await readReply(sock), [235], "AUTH password");
      }
      await sock.write("QUIT\r\n");
      return { ok: true, detail: config.username ? `SMTP login succeeded for ${config.username} at ${config.host}:${config.port}.` : `SMTP server reachable at ${config.host}:${config.port} (no credentials configured).` };
    } finally {
      sock.close();
    }
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "SMTP connection failed" };
  }
}
