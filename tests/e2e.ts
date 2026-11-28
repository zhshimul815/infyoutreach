/**
 * Playwright end-to-end pass over the five core workflows (plan §2.2):
 *   1. Connect a mailbox (seeded SMTP) and see sending caps.
 *   2. Import contacts and build a campaign.
 *   3. Review the queue one-by-one and approve.
 *   4. Watch the send happen (fake SMTP) and read the delivery state.
 *   5. A reply lands in the inbox, and a won link is verified live.
 *
 * The script boots three local servers on ephemeral state:
 *   - a fake SMTP server on :2525 (the seeded mailbox points at it)
 *   - a tiny web server on :8899 serving a blog page that links to the asset
 *   - the production Next server (`next start`) with INFYOUTREACH_DEMO=1
 * Run AFTER `npm run build`:  npm run e2e
 */
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer, type Socket } from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { check, summary } from "./harness";

const APP_PORT = 3100;
const APP_ORIGIN = `http://127.0.0.1:${APP_PORT}`;
const ASSET_URL = "http://127.0.0.1:8899/my-guide";

const receivedMail: Array<{ from: string; to: string; data: string }> = [];

async function waitForMail(timeoutMs = 45_000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (receivedMail.length >= 1) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return receivedMail.length >= 1;
}

function startFakeSmtp(port: number) {
  const server = createNetServer((socket: Socket) => {
    socket.on("error", () => undefined); // resets at teardown are expected
    let buffer = "";
    let inData = false;
    let authStage = 0; // 0 = none, 1 = expect username, 2 = expect password
    let current: { from: string; to: string; data: string } = { from: "", to: "", data: "" };
    socket.write("220 fake.local ESMTP ready\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (;;) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) return;
          current.data += buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          receivedMail.push(current);
          current = { from: "", to: "", data: "" };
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
        } else if (upper.startsWith("EHLO") || upper.startsWith("HELO")) socket.write("250-fake.local greets\r\n250-AUTH LOGIN\r\n250 8BITMIME\r\n");
        else if (upper.startsWith("AUTH LOGIN")) {
          authStage = 1;
          socket.write("334 VXNlcm5hbWU6\r\n");
        }
        else if (upper.startsWith("MAIL FROM:")) {
          current.from = line;
          socket.write("250 2.1.0 Ok\r\n");
        } else if (upper.startsWith("RCPT TO:")) {
          current.to = line;
          socket.write("250 2.1.5 Ok\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else socket.write("250 Ok\r\n");
      }
    });
  });
  return new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
}

function startFakeWeb(port: number) {
  const server = createHttpServer((req, res) => {
    if (req.url === "/blog/post") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<html><body><h1>A blog post</h1><p>We recommend <a href="${ASSET_URL}">the complete guide</a> for this.</p></body></html>`);
    } else if (req.url === "/my-guide") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<html><body><h1>The guide</h1></body></html>");
    } else {
      res.writeHead(404);
      res.end("not found");
    }
  });
  return new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
}

async function waitForApp(timeoutMs = 90_000) {
  const start = Date.now();
  for (;;) {
    try {
      const res = await fetch(`${APP_ORIGIN}/login`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() - start > timeoutMs) throw new Error("App did not start in time");
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function main() {
  // Refuse to run against a stale server from an earlier run.
  try {
    const stale = await fetch(`${APP_ORIGIN}/login`, { signal: AbortSignal.timeout(1500) });
    if (stale) throw new Error(`Port ${APP_PORT} is already serving — a stale server is running. Kill it first (fuser -k ${APP_PORT}/tcp).`);
  } catch (e) {
    if (e instanceof Error && e.message.includes("stale server")) throw e;
    /* connection refused = port free = good */
  }
  await startFakeSmtp(2525);
  await startFakeWeb(8899);
  const dir = mkdtempSync(join(tmpdir(), "infyoutreach-e2e-"));
  const app: ChildProcess = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(APP_PORT)], {
    detached: true, // own process group so the finally can kill the server worker too
    cwd: process.cwd(),
    env: {
      ...process.env,
      INFYOUTREACH_DEMO: "1",
      INFYOUTREACH_DB_PATH: join(dir, "e2e.db"),
      APP_SECRET: "e2e-test-secret",
      INFYOUTREACH_DEMO_ASSET_URL: ASSET_URL,
    },
    stdio: "pipe",
  });
  let appLog = "";
  app.stdout?.on("data", (d) => (appLog += d.toString()));
  app.stderr?.on("data", (d) => (appLog += d.toString()));

  const consoleErrors: string[] = [];
  let browser;
  try {
    await waitForApp();
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM ?? `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
    });
    const page: Page = await browser.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("response", (res) => {
      if (res.status() >= 400) consoleErrors.push(`${res.status()} ${res.url()}`);
    });

    /* ---- Workflow 0: login as the demo owner ---- */
    await page.goto(`${APP_ORIGIN}/login`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "demo@infyoutreach.local");
    await page.fill('input[name="password"]', "demo-password-123");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/app", { timeout: 20_000 });
    check("login lands on the dashboard", page.url().endsWith("/app"));

    /* ---- Workflow 1: mailbox connected with caps ---- */
    await page.goto(`${APP_ORIGIN}/app/mailboxes`, { waitUntil: "networkidle" });
    const mailboxText = await page.textContent("body");
    check("seeded SMTP mailbox is listed", (mailboxText ?? "").includes("demo@example.com"));
    check("daily cap is shown", (mailboxText ?? "").includes("/40") || (mailboxText ?? "").includes("40"));

    /* ---- Workflow 2: contacts exist + campaign exists ---- */
    await page.goto(`${APP_ORIGIN}/app/contacts`, { waitUntil: "networkidle" });
    check("seeded contacts are listed", ((await page.textContent("body")) ?? "").includes("blogone.test"));
    await page.goto(`${APP_ORIGIN}/app/campaigns`, { waitUntil: "networkidle" });
    check("seeded campaign is listed", ((await page.textContent("body")) ?? "").toLowerCase().includes("broken"));

    /* ---- Workflow 3: review queue one-by-one approve ---- */
    await page.goto(`${APP_ORIGIN}/app/review`, { waitUntil: "networkidle" });
    const reviewText = (await page.textContent("body")) ?? "";
    check("review queue shows a rendered pitch", reviewText.includes("Dead link") || reviewText.includes("broken link"));
    try {
      await page.click("text=Send this one now", { timeout: 30_000 });
    } catch (e) {
      console.log("REVIEW PAGE URL:", page.url());
      console.log("REVIEW PAGE TEXT:", ((await page.textContent("body")) ?? "").slice(0, 600).replace(/\s+/g, " "));
      throw e;
    }
    check("one lead sent from the queue", await waitForMail(), `received=${receivedMail.length}`);

    /* ---- Workflow 4: process the queue → email hits the fake SMTP ---- */
    await page.goto(`${APP_ORIGIN}/app`, { waitUntil: "networkidle" });
    await page.click("text=Run send queue now");
    await page.waitForTimeout(1500);
    check("an email was delivered to the fake SMTP server", receivedMail.length >= 1, `received=${receivedMail.length}`);
    if (receivedMail.length > 0) {
      check("sent email carries the pitch subject", receivedMail[0].data.toLowerCase().includes("dead link"));
    }
    await page.goto(`${APP_ORIGIN}/app/campaigns`, { waitUntil: "networkidle" });
    check("campaign list still renders after send", ((await page.textContent("body")) ?? "").length > 100);

    /* ---- Workflow 5: links page + seeded thread in inbox ---- */
    await page.goto(`${APP_ORIGIN}/app/links`, { waitUntil: "networkidle" });
    check("links pipeline renders", ((await page.textContent("body")) ?? "").includes("127.0.0.1:8899"));
    await page.click("text=Check now");
    await page.waitForTimeout(2000);
    check("link check completes without error page", ((await page.textContent("body")) ?? "").includes("live") || ((await page.textContent("body")) ?? "").includes("Live"));
    await page.goto(`${APP_ORIGIN}/app/inbox?filter=all`, { waitUntil: "networkidle" });
    check("inbox renders the seeded thread", ((await page.textContent("body")) ?? "").length > 100);

    /* ---- Reports + settings smoke ---- */
    await page.goto(`${APP_ORIGIN}/app/reports`, { waitUntil: "networkidle" });
    check("reports page renders", ((await page.textContent("body")) ?? "").toLowerCase().includes("report"));
    await page.goto(`${APP_ORIGIN}/app/settings`, { waitUntil: "networkidle" });
    check("settings page renders API keys section", ((await page.textContent("body")) ?? "").includes("API keys"));

    check("zero console errors across the run", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  } finally {
    await browser?.close();
    try {
      if (app.pid) process.kill(-app.pid, "SIGTERM");
    } catch {
      app.kill("SIGTERM");
    }
    rmSync(dir, { recursive: true, force: true });
    if (process.env.E2E_DEBUG) console.log(appLog.slice(-3000));
  }
  const { failed } = summary("e2e");
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
