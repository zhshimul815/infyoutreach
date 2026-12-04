/**
 * BYOK multi-provider LLM layer — NO credits, NO metering by infyOutreach.
 * The user runs the assistant on THEIR OWN AI accounts:
 *  - openai:      user's OpenAI API key      (default base https://api.openai.com/v1)
 *  - anthropic:   user's Anthropic API key  (https://api.anthropic.com/v1/messages)
 *  - gemini:      user's Google Gemini key   (generativelanguage.googleapis.com)
 *  - openrouter:  preset OpenAI-compatible endpoint
 *  - custom:      ANY OpenAI-compatible base URL + key + model — OpenRouter,
 *                 Groq, Together, Mistral, DeepSeek, xAI, or a local Ollama /
 *                 LM Studio server (key optional for local endpoints).
 * Model names are free-text config, never hardcoded-only, so new models work
 * without a code change. Keys are encrypted at rest (AES-GCM, APP_SECRET) and
 * write-only in the UI.
 *
 * HONEST LIMIT: a ChatGPT Plus / Claude Pro *subscription login* cannot be
 * used as an API by a third-party app — OpenAI/Anthropic require API keys.
 * "Use your own ChatGPT/Claude" here means your API key, billed to your own
 * account, unlimited by us. No subscription-cookie/session hijacking is done.
 *
 * When NO key is configured every caller falls back to transparent
 * rule-based logic and says AI is off — AI output is never faked.
 */
import type { Db } from "./db";
import { q1 } from "./db";
import { decryptSecret } from "./crypto";
import { getRuntimeEnv } from "./providers/index";
import type { Classification } from "./inbox";

export type AiProviderId = "openai" | "anthropic" | "gemini" | "openrouter" | "custom";
export interface AiConfig { provider: string; model: string; apiKey: string; baseUrl: string; }
export const AI_PROVIDERS: Array<{ id: AiProviderId; label: string; defaultModel: string; defaultBaseUrl: string; keyRequired: boolean }> = [
  { id: "openai", label: "OpenAI (your API key)", defaultModel: "gpt-4o-mini", defaultBaseUrl: "https://api.openai.com/v1", keyRequired: true },
  { id: "anthropic", label: "Anthropic Claude (your API key)", defaultModel: "claude-sonnet-4-5", defaultBaseUrl: "https://api.anthropic.com/v1", keyRequired: true },
  { id: "gemini", label: "Google Gemini (your API key)", defaultModel: "gemini-2.5-flash", defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta", keyRequired: true },
  { id: "openrouter", label: "OpenRouter (OpenAI-compatible)", defaultModel: "openai/gpt-4o-mini", defaultBaseUrl: "https://openrouter.ai/api/v1", keyRequired: true },
  { id: "custom", label: "Custom OpenAI-compatible (Groq / Together / Mistral / DeepSeek / xAI / Ollama / LM Studio…)", defaultModel: "", defaultBaseUrl: "", keyRequired: false },
];
export function defaultModel(provider: string): string { return AI_PROVIDERS.find(p => p.id === provider)?.defaultModel || "gpt-4o-mini"; }
export function defaultBaseUrl(provider: string): string { return AI_PROVIDERS.find(p => p.id === provider)?.defaultBaseUrl || ""; }
function normBase(config: AiConfig): string { return (config.baseUrl || defaultBaseUrl(config.provider)).replace(/\/$/, ""); }

export async function getAiConfig(db: Db, workspaceId?: string): Promise<AiConfig | null> {
  const row = workspaceId
    ? await q1<{ provider: string; model: string; api_key_enc: string; base_url: string }>(db, "SELECT * FROM ai_configs WHERE enabled = 1 AND (workspace_id = ? OR workspace_id IS NULL) ORDER BY workspace_id DESC, created_at DESC LIMIT 1", workspaceId)
    : await q1<{ provider: string; model: string; api_key_enc: string; base_url: string }>(db, "SELECT * FROM ai_configs WHERE enabled = 1 ORDER BY created_at DESC LIMIT 1");
  if (!row) return null;
  const env = await getRuntimeEnv();
  let apiKey = "";
  if (row.api_key_enc) { try { apiKey = await decryptSecret(env.APP_SECRET ?? "", row.api_key_enc); } catch { return null; } }
  const keyRequired = AI_PROVIDERS.find(p => p.id === row.provider)?.keyRequired ?? true;
  if (keyRequired && !apiKey) return null;
  if (row.provider === "custom" && !row.base_url) return null;
  return { provider: row.provider, model: row.model || defaultModel(row.provider), apiKey, baseUrl: row.base_url || "" };
}

/** Pure request shaping — unit-tested with mocked fetch. */
export function buildAiRequest(config: AiConfig, prompt: string, maxTokens = 800): { url: string; headers: Record<string, string>; body: unknown } {
  if (config.provider === "anthropic") return {
    url: `${normBase({ ...config, baseUrl: config.baseUrl || "https://api.anthropic.com/v1" })}/messages`,
    headers: { "x-api-key": config.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: { model: config.model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] },
  };
  if (config.provider === "gemini") return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent?key=${encodeURIComponent(config.apiKey)}`,
    headers: { "content-type": "application/json" },
    body: { contents: [{ parts: [{ text: prompt }] }] },
  };
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
  return { url: `${normBase(config)}/chat/completions`, headers, body: { model: config.model, messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature: 0.2 } };
}
export function parseAiResponse(provider: string, data: unknown): string | null {
  const d = data as { content?: Array<{ text?: string }>; candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; choices?: Array<{ message?: { content?: string } }> };
  if (provider === "anthropic") return d.content?.[0]?.text ?? null;
  if (provider === "gemini") return d.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  return d.choices?.[0]?.message?.content ?? null;
}
export interface AiResult { text: string | null; error: string | null; }
export async function aiCompleteDetailed(config: AiConfig, prompt: string, fetchFn: typeof fetch = fetch): Promise<AiResult> {
  const req = buildAiRequest(config, prompt);
  if (!req.url.startsWith("http")) return { text: null, error: "No base URL configured for this provider." };
  try {
    const res = await fetchFn(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body) });
    if (!res.ok) { let detail = ""; try { detail = (await res.text()).slice(0, 300); } catch { /* ignore */ } return { text: null, error: `Provider returned HTTP ${res.status}${detail ? `: ${detail}` : ""}` }; }
    return { text: parseAiResponse(config.provider, await res.json()), error: null };
  } catch (e) { return { text: null, error: e instanceof Error ? e.message : "Network error contacting provider." }; }
}
export async function aiComplete(config: AiConfig, prompt: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  return (await aiCompleteDetailed(config, prompt, fetchFn)).text;
}
export async function testAiConnection(config: AiConfig, fetchFn: typeof fetch = fetch): Promise<{ ok: boolean; error: string | null; sample: string | null }> {
  const r = await aiCompleteDetailed(config, "Reply with exactly: OK", fetchFn);
  return { ok: !!r.text, error: r.error, sample: r.text?.slice(0, 120) ?? null };
}

const LABELS: Classification[] = ["interested", "not-interested", "neutral", "referral", "ooo", "bounce", "unsubscribe"];
export async function aiClassifyReply(config: AiConfig, subject: string, body: string, fetchFn: typeof fetch = fetch): Promise<Classification | null> {
  const out = await aiComplete(config, `Classify this email reply into exactly one label: ${LABELS.join(", ")}.\nReply with only the label.\n\nSubject: ${subject}\n\n${body.slice(0, 2000)}`, fetchFn);
  const label = out?.trim().toLowerCase();
  return LABELS.includes(label as Classification) ? (label as Classification) : null;
}
export async function aiDraftPersonalisation(config: AiConfig, templateBody: string, contextSummary: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  return aiComplete(config, `Rewrite this outreach email draft to feel personally written for the recipient, keeping every fact and the same offer. Keep it plain and honest, no hype. Recipient context: ${contextSummary}\n\nDraft:\n${templateBody}`, fetchFn);
}
