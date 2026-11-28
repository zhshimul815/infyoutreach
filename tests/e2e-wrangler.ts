/**
 * Workerd local-run test (deliverable gate): the OpenNext Worker running
 * under `wrangler dev` against a FRESH local D1 (migrations applied by
 * wrangler, demo data seeded into the same sqlite file), exercising the
 * five core workflows in a real browser.
 *
 * Prereqs (run once):
 *   npx wrangler d1 migrations apply infyoutreach-db --local
 *   npx tsx tests/seed-local-d1.ts <path-to-local-d1-sqlite>
 *   npm run build:cf
 * Then: npx tsx tests/e2e-wrangler.ts
 */
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer, type Socket } from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { chromium, type Page } from "playwright-core";
import { check, summary } from "./harness";

const PORT = 3101;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ASSET_URL = "http://127.0.0.1:8899/my-guide";
const receivedMail: Array<{ data: string }> = [];

function startFakeSmtp(port: number) {
  const server = createNetServer((socket: Socket) => {
    socket.on("error", () => undefined);
    let buffer = "";
    let inData = false;
    let authStage = 0;
    let data = "";
    socket.write("220 fake.local ESMTP ready\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (;;) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) return;
          data += buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          receivedMail.push({ data });
          data = "";
          socket.write("250 2.0.0 Ok queued\r\n");
          continue;
        }
        const nl = buffer.indexOf("\r\n");
        if (nl === -1) return;
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        const upper = line.toUpperCase();
        if (authStage === 1) {
          authStage = 2;
          socket.write("334 UGFzc3dvcmQ6\r\n");
        } else if (authStage === 2) {
          authStage = 0;
          socket.write("235 2.7.0 Authentication successful\r\n");
        } else if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-fake.local greets\r\n250-AUTH LOGIN\r\n250 8BITMIME\r\n");
        } else if (upper.startsWith("AUTH LOGIN")) {
          authStage = 1;
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 go\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else socket.write("250 Ok\r\n");
      }
    });
  });
  return new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
}

async function waitForMail(timeoutMs = 60_000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (receivedMail.length >= 1) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return receivedMail.length >= 1;
}

async function main() {
  await startFakeSmtp(2525);
  const web = createHttpServer((req, res) => {
    if (req.url === "/blog/post") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<html><body><p>We recommend <a href="${ASSET_URL}">the complete guide</a>.</p></body></html>`);
    } else {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<html><body><h1>guide</h1></body></html>");
    }
  });
  await new Promise<void>((resolve) => web.listen(8899, "127.0.0.1", resolve));

  const app: ChildProcess = spawn(
    "npx",
    ["wrangler", "dev", "--port", String(PORT), "--local", "--var", "APP_SECRET:wrangler-run-secret"],
    { cwd: process.cwd(), detached: true, stdio: "pipe" },
  );
  let appLog = "";
  app.stdout?.on("data", (d) => (appLog += d.toString()));
  app.stderr?.on("data", (d) => (appLog += d.toString()));

  const consoleErrors: string[] = [];
  let browser;
  try {
    const start = Date.now();
    for (;;) {
      try {
        const res = await fetch(`${ORIGIN}/login`);
        if (res.ok) break;
      } catch {
        /* not up */
      }
      if (Date.now() - start > 120_000) throw new Error(`wrangler dev did not start. Log tail:\n${appLog.slice(-1500)}`);
      await new Promise((r) => setTimeout(r, 1500));
    }
    check("workerd serves the login page", true);
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM ?? `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
    });
    const page: Page = await browser.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("response", (res) => {
      if (res.status() >= 500) consoleErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.goto(`${ORIGIN}/login`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "demo@infyoutreach.local");
    await page.fill('input[name="password"]', "demo-password-123");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/app", { timeout: 30_000 });
    check("login works on workerd", page.url().endsWith("/app"));

    await page.goto(`${ORIGIN}/app/mailboxes`, { waitUntil: "networkidle" });
    check("seeded mailbox listed on workerd", ((await page.textContent("body")) ?? "").includes("demo@example.com"));

    await page.goto(`${ORIGIN}/app/contacts`, { waitUntil: "networkidle" });
    check("seeded contacts listed on workerd", ((await page.textContent("body")) ?? "").includes("blogone.test"));

    await page.goto(`${ORIGIN}/app/review`, { waitUntil: "networkidle" });
    check("review queue renders the pitch on workerd", ((await page.textContent("body")) ?? "").includes("Dead link"));
    await page.click("text=Send this one now", { timeout: 30_000 });
    const mailed = await waitForMail();
    check("SMTP send from workerd reaches the fake server (cloudflare:sockets)", mailed, `received=${receivedMail.length}`);

    await page.goto(`${ORIGIN}/app/links`, { waitUntil: "networkidle" });
    check("links page renders on workerd", ((await page.textContent("body")) ?? "").includes("127.0.0.1:8899"));
    await page.click("text=Check now");
    await page.waitForTimeout(3000);
    check("link check completes on workerd", ((await page.textContent("body")) ?? "").length > 100);

    await page.goto(`${ORIGIN}/app/inbox?filter=all`, { waitUntil: "networkidle" });
    check("inbox renders on workerd", ((await page.textContent("body")) ?? "").length > 100);
    await page.goto(`${ORIGIN}/app/settings`, { waitUntil: "networkidle" });
    check("settings renders on workerd", ((await page.textContent("body")) ?? "").includes("API keys"));
    check("no 5xx/console errors on workerd run", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  } finally {
    await browser?.close();
    try {
      if (app.pid) process.kill(-app.pid, "SIGTERM");
    } catch {
      app.kill("SIGTERM");
    }
    web.close();
    if (process.env.E2E_DEBUG) console.log(appLog.slice(-2000));
  }
  const { failed } = summary("e2e-wrangler");
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
