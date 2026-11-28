/**
 * SMTP client test against a local fake SMTP server (no STARTTLS advertised —
 * the client must send in plain mode when the server doesn't offer it, which
 * is exactly the local/demo path). Run: npx tsx tests/smtp.ts
 */
import { createServer, type Socket } from "node:net";
import { check, eq, summary } from "./harness";

interface Captured {
  mailFrom: string;
  rcptTo: string;
  data: string;
}

function startFakeSmtp(): Promise<{ port: number; captured: Captured; close: () => void }> {
  const captured: Captured = { mailFrom: "", rcptTo: "", data: "" };
  const server = createServer((socket: Socket) => {
    let buffer = "";
    let inData = false;
    socket.write("220 fake.local ESMTP ready\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (;;) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) return;
          captured.data += buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          socket.write("250 2.0.0 Ok queued\r\n");
          continue;
        }
        const nl = buffer.indexOf("\r\n");
        if (nl === -1) return;
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          // Deliberately no STARTTLS and no AUTH advertised.
          socket.write("250-fake.local greets\r\n250 8BITMIME\r\n");
        } else if (upper.startsWith("MAIL FROM:")) {
          captured.mailFrom = line;
          socket.write("250 2.1.0 Ok\r\n");
        } else if (upper.startsWith("RCPT TO:")) {
          captured.rcptTo = line;
          socket.write("250 2.1.5 Ok\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else if (upper.startsWith("RSET")) {
          socket.write("250 Ok\r\n");
        } else {
          socket.write("250 Ok\r\n");
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({ port, captured, close: () => server.close() });
    });
  });
}

async function main() {
  const { smtpSend, smtpTest } = await import("../src/lib/providers/smtp-client");
  const { mimeMessage } = await import("../src/lib/providers/types");
  const fake = await startFakeSmtp();
  try {
    const test = await smtpTest({ host: "127.0.0.1", port: fake.port, secure: false, username: "", password: "" });
    check("smtpTest connects to fake server", test.ok, test.detail);
    const mime = mimeMessage({
      from: "demo@example.com",
      fromName: "Demo",
      to: "erin@blog.test",
      subject: "Broken link on your resources page",
      text: "Hi Erin, found a broken link.",
    });
    await smtpSend({ host: "127.0.0.1", port: fake.port, secure: false, username: "", password: "" }, mime, "demo@example.com", "erin@blog.test");
    check("MAIL FROM captured", fake.captured.mailFrom.includes("demo@example.com"), fake.captured.mailFrom);
    check("RCPT TO captured", fake.captured.rcptTo.includes("erin@blog.test"), fake.captured.rcptTo);
    check("message subject delivered", fake.captured.data.includes("Subject: Broken link on your resources page"));
    check("message body delivered", fake.captured.data.includes("found a broken link"));
    eq("no STARTTLS attempted against non-advertising server", fake.captured.data.includes("STARTTLS"), false);
  } finally {
    fake.close();
  }
  const { failed } = summary("smtp");
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
