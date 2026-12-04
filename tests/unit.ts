/**
 * Unit tests: templating/spintax, verification, dedupe, send-engine math,
 * reply classification, link checker, webhook signatures, crypto, PDF.
 * Run with: npx tsx tests/unit.ts
 */
import { readFileSync } from "node:fs";
import { check, eq, summary } from "./harness";
import {
  contactContext,
  extractVariables,
  missingVariables,
  renderSpintax,
  renderTemplate,
  seededRandom,
  spamCheck,
} from "../src/lib/templating";
import {
  dedupeByDomain,
  dedupeByEmail,
  emailSyntaxValid,
  isDisposable,
  isRoleAccount,
  normaliseEmail,
  verifyEmail,
} from "../src/lib/verification";
import { addBusinessDays, effectiveDailyCap, isWithinWindow, jitterSeconds } from "../src/lib/engine";
import { classifyReply, parseOooReturnDate } from "../src/lib/inbox";
import { findLinkInHtml, normaliseUrl } from "../src/lib/links";
import { decryptSecret, encryptSecret, hashPassword, totpCode, verifyPassword, verifyTotp } from "../src/lib/crypto";
import { verifySvixSignature } from "../src/lib/providers/resend";
import { parseSesSns, signSigV4, verifySnsSignature } from "../src/lib/providers/ses";
import { buildPdf } from "../src/lib/reports";
import { buildAiRequest, parseAiResponse, aiCompleteDetailed, testAiConnection, getAiConfig } from "../src/lib/ai";
import { MCP_TOOLS } from "../src/lib/mcp-tools";
import { scoreMailbox } from "../src/lib/health";
import { warmupDailyTarget } from "../src/lib/warmup";
import { answerQuestion } from "../src/lib/assistant";
import type { MailboxRow } from "../src/lib/rows";

async function main() {
  /* ---------------- templating ---------------- */
  const ctx = contactContext({
    contact: { email: "erin@blog.test", name: "Erin Smith", website: "https://blog.test" },
    custom: { targetPage: "https://blog.test/resources", brokenUrl: "https://blog.test/old-guide" },
    asset: { url: "https://example.com/my-guide", title: "My Guide" },
  });
  eq("variables extracted", extractVariables("Hi {{firstName}} — {{custom.targetPage}}"), ["firstName", "custom.targetPage"]);
  const rendered = renderTemplate("Hi {{firstName}}, saw {{targetPage}} links to {{brokenUrl}}.", ctx, "seed-1");
  check("template renders contact fields", rendered.text === "Hi Erin, saw https://blog.test/resources links to https://blog.test/old-guide.", rendered.text);
  eq("no missing vars when context complete", rendered.missing, []);
  const withMissing = renderTemplate("Hello {{firstName}} from {{company}}", ctx, "s");
  check("missing variable detected", withMissing.missing.includes("company"), JSON.stringify(withMissing.missing));
  const fallback = renderTemplate("Hi {{nickname|there}}", ctx, "s");
  check("fallback used for missing variable", fallback.text === "Hi there", fallback.text);
  eq("missingVariables direct", missingVariables("{{a}} {{b.c}}", { a: 1, b: { c: 2 } }), []);

  /* ---------------- spintax ---------------- */
  const spun = renderSpintax("{Hi|Hello|Hey} there", seededRandom("fixed-seed"));
  check("spintax picks one option", ["Hi there", "Hello there", "Hey there"].includes(spun), spun);
  const spunAgain = renderSpintax("{Hi|Hello|Hey} there", seededRandom("fixed-seed"));
  eq("spintax is deterministic per seed", spunAgain, spun);
  const nested = renderSpintax("{A {x|y}|B} end", seededRandom("n"));
  check("nested spintax resolves fully", !nested.includes("{") && !nested.includes("}"), nested);

  /* ---------------- spam check ---------------- */
  const clean = spamCheck("Quick note about your resources page", "Hi Erin, I found a broken link on your resources page. I wrote a guide that covers the same topic. Happy to send details.");
  check("clean email scores low", clean.score <= 2, `score=${clean.score} ${clean.warnings.join(";")}`);
  const spammy = spamCheck("FREE MONEY!!! ACT NOW", "Congratulations! You WON a guaranteed prize. Click here: http://bit.ly/x http://t.co/y http://tinyurl.com/z http://goo.gl/w");
  check("spammy email scores high", spammy.score >= 4, `score=${spammy.score}`);

  /* ---------------- verification ---------------- */
  check("syntax valid", emailSyntaxValid("erin@blog.test"));
  check("syntax invalid (no @)", !emailSyntaxValid("erin.blog.test"));
  check("syntax invalid (spaces)", !emailSyntaxValid("er in@blog.test"));
  check("disposable detected", isDisposable("x@mailinator.com"));
  check("role account detected", isRoleAccount("info@blog.test"));
  check("person not role account", !isRoleAccount("erin@blog.test"));
  eq("normalise trims + lowercases", normaliseEmail("  Erin@Blog.TEST "), "erin@blog.test");
  const vInvalid = await verifyEmail("not-an-email", {});
  eq("invalid syntax → invalid", vInvalid.status, "invalid");
  const vDisposable = await verifyEmail("x@yopmail.com", {});
  eq("disposable → invalid", vDisposable.status, "invalid");
  const vRole = await verifyEmail("editor@blog.test", {});
  check("role account → risky or valid with reason", vRole.status === "risky" || vRole.reason.length > 0, vRole.status);

  /* ---------------- dedupe ---------------- */
  const byEmail = dedupeByEmail([{ email: "a@x.test" }, { email: "A@x.test" }, { email: "b@x.test" }]);
  eq("dedupe by email keeps 2", byEmail.kept.length, 2);
  eq("dedupe by email flags 1", byEmail.duplicates.length, 1);
  const byDomain = dedupeByDomain([{ email: "a@x.test" }, { email: "b@x.test" }, { email: "c@y.test" }]);
  eq("dedupe by domain keeps 2", byDomain.kept.length, 2);

  /* ---------------- engine math ---------------- */
  const fri = new Date("2026-11-27T12:00:00Z"); // Friday
  eq("addBusinessDays Fri +1 = Mon", addBusinessDays(fri, 1).toISOString().slice(0, 10), "2026-11-30");
  eq("addBusinessDays Fri +3 = Wed", addBusinessDays(fri, 3).toISOString().slice(0, 10), "2026-12-02");
  eq("addBusinessDays +0 = same day", addBusinessDays(fri, 0).toISOString().slice(0, 10), "2026-11-27");

  const baseMailbox = {
    id: "m1", label: "M", email: "me@example.com", kind: "smtp", provider_id: null, credentials_enc: "",
    signature: "", daily_cap: 40, hourly_cap: 10, timezone: "UTC", window_start: "08:00", window_end: "18:00",
    weekdays_only: 0, ramp_up: 0, ramp_started_at: null, status: "active", health_note: "", poll_cursor: "",
    sent_today: 0, sent_today_date: "", bounce_count: 0, complaint_count: 0, created_at: "",
  } as unknown as MailboxRow;
  check("inside window at 10:00 UTC", isWithinWindow(baseMailbox, new Date("2026-11-30T10:00:00Z")));
  check("outside window at 20:00 UTC", !isWithinWindow(baseMailbox, new Date("2026-11-30T20:00:00Z")));
  const rampMailbox = { ...baseMailbox, ramp_up: 1, ramp_started_at: new Date(Date.now() - 4 * 86400_000).toISOString() } as MailboxRow;
  const rampCap = effectiveDailyCap(rampMailbox);
  check("ramp-up cap is below full cap early on", rampCap < 40 && rampCap >= 5, `cap=${rampCap}`);
  eq("no ramp → full cap", effectiveDailyCap(baseMailbox), 40);
  const j1 = jitterSeconds("lead-1");
  const j2 = jitterSeconds("lead-1");
  eq("jitter deterministic per seed", j1, j2);
  check("jitter within bounds", j1 >= 0 && j1 <= 240, `j=${j1}`);

  /* ---------------- classification ---------------- */
  eq("classify interested", classifyReply("Re: your guide", "Sounds good — please send me the details and I will take a look."), "interested");
  eq("classify not-interested", classifyReply("Re: pitch", "Not interested, thanks."), "not-interested");
  eq("classify unsubscribe", classifyReply("", "Unsubscribe me from these emails."), "unsubscribe");
  eq("classify ooo", classifyReply("Out of office", "I am out of office until Monday and will reply when I return."), "ooo");
  eq("classify referral", classifyReply("Re: pitch", "You should talk to our editor — looping her in here."), "referral");
  const oooDate = parseOooReturnDate("I will be back on 2027-01-15 and will reply then.", new Date("2026-12-01T00:00:00Z"));
  check("OOO return date parsed", oooDate?.toISOString().slice(0, 10) === "2027-01-15", String(oooDate));
  eq("OOO past date ignored", parseOooReturnDate("Back on 2020-01-01.", new Date("2026-12-01T00:00:00Z")), null);

  /* ---------------- link checker ---------------- */
  const html = `<html><body><a href="https://example.com/my-guide" rel="nofollow">the guide</a> <a href='https://EXAMPLE.com/my-guide/'>My Guide</a></body></html>`;
  const found = findLinkInHtml(html, "https://example.com/my-guide");
  check("link found in HTML", found.found);
  check("anchor text captured", found.anchorText.length > 0, found.anchorText);
  const notFound = findLinkInHtml("<html><body><a href='https://other.com/x'>x</a></body></html>", "https://example.com/my-guide");
  check("missing link not found", !notFound.found);
  eq("normaliseUrl strips www + trailing slash", normaliseUrl("https://www.example.com/my-guide/"), "https://example.com/my-guide");

  /* ---------------- crypto ---------------- */
  const secret = "test-secret-for-unit-tests";
  const enc = await encryptSecret(secret, "hunter2-and-tokens");
  check("encryption is not plaintext", !enc.includes("hunter2"));
  eq("decrypt roundtrip", await decryptSecret(secret, enc), "hunter2-and-tokens");
  let wrongSecretFailed = false;
  try {
    await decryptSecret("wrong-secret", enc);
  } catch {
    wrongSecretFailed = true;
  }
  check("wrong key cannot decrypt", wrongSecretFailed);
  const hash = await hashPassword("correct horse battery");
  check("password verifies", await verifyPassword("correct horse battery", hash));
  check("wrong password rejected", !(await verifyPassword("wrong password", hash)));
  const totpSecret = "JBSWY3DPEHPK3PXP";
  const code = await totpCode(totpSecret, 1_700_000_000_000);
  check("TOTP code verifies in window", await verifyTotp(totpSecret, code, 1_700_000_000_000));
  check("TOTP wrong code rejected", !(await verifyTotp(totpSecret, "000000", 1_700_000_000_000)));

  /* ---------------- Svix (Resend) webhook signature ---------------- */
  const svixSecret = "whsec_" + Buffer.from("svix-test-secret-0123456789abcd").toString("base64");
  const msgId = "msg_test_1";
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ type: "email.delivered", data: { email_id: "x" } });
  const { createHmac } = await import("node:crypto");
  const keyBytes = Buffer.from(svixSecret.slice("whsec_".length), "base64");
  const svixSig = createHmac("sha256", keyBytes).update(`${msgId}.${ts}.${body}`).digest("base64");
  check("valid Svix signature accepted", await verifySvixSignature(svixSecret, msgId, ts, body, `v1,${svixSig}`));
  check("tampered Svix signature rejected", !(await verifySvixSignature(svixSecret, msgId, ts, body + " ", `v1,${svixSig}`)));

  /* ---------------- SNS signature + SES parsing ---------------- */
  const snsPayload = JSON.parse(readFileSync("tests/fixtures/sns-notification.json", "utf8")) as Record<string, unknown>;
  const certPem = readFileSync("tests/fixtures/sns-cert.pem", "utf8");
  check("valid SNS signature accepted", await verifySnsSignature(snsPayload, async () => certPem));
  const tampered = { ...snsPayload, Message: (snsPayload.Message as string).replace("Permanent", "Transient") };
  check("tampered SNS message rejected", !(await verifySnsSignature(tampered, async () => certPem)));
  const sesEvents = parseSesSns(snsPayload);
  eq("SES bounce parsed to one event", sesEvents.length, 1);
  eq("SES bounce kind", sesEvents[0]?.kind, "bounce-hard");
  eq("SES bounce email", sesEvents[0]?.email, "erin@blog.test");

  /* ---------------- SigV4 ---------------- */
  const sig = await signSigV4({
    method: "POST",
    host: "email.us-east-1.amazonaws.com",
    path: "/",
    body: "Action=SendEmail&Version=2010-12-01",
    service: "ses",
    region: "us-east-1",
    accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    now: new Date("2026-11-29T00:00:00Z"),
  });
  check(
    "SigV4 authorization header shape",
    sig.authorization.startsWith("AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20261129/us-east-1/ses/aws4_request"),
    sig.authorization,
  );
  check("SigV4 signature is 64-hex", /^[0-9a-f]{64}$/.test(sig.authorization.split("Signature=")[1] ?? ""));

  /* ---------------- PDF writer ---------------- */
  const pdf = buildPdf("Test report", ["Line one", "Line two with — dash"]);
  const pdfText = Buffer.from(pdf).toString("latin1");
  check("PDF header", pdfText.startsWith("%PDF-1.4"));
  check("PDF has EOF", pdfText.trimEnd().endsWith("%%EOF"));


  /* ---------------- v2: AI provider abstraction ---------------- */
  const oa = buildAiRequest({ provider: "openai", model: "gpt-4o", apiKey: "k1", baseUrl: "" }, "hi");
  eq("openai request url", oa.url, "https://api.openai.com/v1/chat/completions");
  eq("openai auth header", (oa.headers as Record<string,string>).authorization, "Bearer k1");
  eq("openai body model is free-text config", (oa.body as { model: string }).model, "gpt-4o");
  const an = buildAiRequest({ provider: "anthropic", model: "claude-custom-x", apiKey: "k2", baseUrl: "" }, "hi");
  eq("anthropic request url", an.url, "https://api.anthropic.com/v1/messages");
  eq("anthropic key header", (an.headers as Record<string,string>)["x-api-key"], "k2");
  const gm = buildAiRequest({ provider: "gemini", model: "gemini-2.5-flash", apiKey: "k3", baseUrl: "" }, "hi");
  check("gemini request url carries model + key", gm.url.includes("gemini-2.5-flash:generateContent?key=k3"), gm.url);
  const cu = buildAiRequest({ provider: "custom", model: "llama3.1", apiKey: "", baseUrl: "http://localhost:11434/v1" }, "hi");
  eq("custom (ollama) request url uses user base URL", cu.url, "http://localhost:11434/v1/chat/completions");
  check("custom local request needs no auth header", !("authorization" in (cu.headers as Record<string,string>)));
  const orr = buildAiRequest({ provider: "custom", model: "deepseek-chat", apiKey: "k4", baseUrl: "https://api.deepseek.com/v1/" }, "hi");
  eq("custom hosted request trims trailing slash", orr.url, "https://api.deepseek.com/v1/chat/completions");
  eq("parse openai response", parseAiResponse("openai", { choices: [{ message: { content: "hello" } }] }), "hello");
  eq("parse anthropic response", parseAiResponse("anthropic", { content: [{ text: "hi" }] }), "hi");
  eq("parse gemini response", parseAiResponse("gemini", { candidates: [{ content: { parts: [{ text: "yo" }] } }] }), "yo");
  const okFetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 })) as unknown as typeof fetch;
  const conn = await testAiConnection({ provider: "openai", model: "gpt-4o-mini", apiKey: "k", baseUrl: "" }, okFetch);
  check("test-connection succeeds on mocked 200", conn.ok && conn.sample === "OK", JSON.stringify(conn));
  const badFetch = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
  const badConn = await testAiConnection({ provider: "openai", model: "gpt-4o-mini", apiKey: "wrong", baseUrl: "" }, badFetch);
  check("test-connection surfaces provider error", !badConn.ok && (badConn.error ?? "").includes("401"), badConn.error ?? "");
  const detailed = await aiCompleteDetailed({ provider: "custom", model: "m", apiKey: "", baseUrl: "" }, "hi");
  check("custom provider without base URL errors plainly, no fake output", detailed.text === null && (detailed.error ?? "").length > 0, JSON.stringify(detailed));

  /* ---------------- v2: no-key degradation ---------------- */
  const fakeDb = { prepare(sql: string) { let params: unknown[] = []; const stmt = { bind(...v: unknown[]) { params = v; void params; return stmt; }, async all() { return { results: [] }; }, async first() { return sql.includes("COUNT") ? { n: 0 } : null; }, async run() { return { meta: { changes: 0, last_row_id: 0 } }; } }; return stmt; }, async exec() { /* noop */ } };
  eq("no AI config when no rows", await getAiConfig(fakeDb as never), null);
  const noKeyAnswer = await answerQuestion(fakeDb as never, "how many contacts?");
  check("assistant degrades to rule-based summary and says AI is off", noKeyAnswer.includes("No AI key configured"), noKeyAnswer.slice(0, 120));

  /* ---------------- v2: MCP / health / warmup ---------------- */
  check("MCP tool count is real and >= 40", MCP_TOOLS.length >= 40, String(MCP_TOOLS.length));
  eq("MCP tool names are unique", new Set(MCP_TOOLS.map(x => x.name)).size, MCP_TOOLS.length);
  const hs = scoreMailbox(100, 5, 0);
  check("health: 5% bounce is risky", hs.risky && hs.score < 100, JSON.stringify(hs));
  const hsOk = scoreMailbox(100, 1, 0);
  check("health: 1% bounce not risky", !hsOk.risky, JSON.stringify(hsOk));
  eq("warmup target starts at 5/day", warmupDailyTarget(null), 5);
  check("warmup target ramps and caps at 40", warmupDailyTarget(new Date(Date.now() - 200 * 86400000).toISOString()) === 40);

  const { passed, failed } = summary("unit");
  process.exit(failed > 0 ? 1 : 0);
  void passed;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
