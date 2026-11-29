/**
 * Optional BYOK AI layer (plan §8.2/§9): reply classification and draft
 * personalisation with the user's own key (OpenAI / Anthropic / Gemini /
 * OpenRouter). The product is fully functional without it — every caller
 * falls back to rules/templates when this returns null.
 */
import type { Db } from "./db";
import { q1 } from "./db";
import { decryptSecret } from "./crypto";
import { getRuntimeEnv } from "./providers/index";
import type { Classification } from "./inbox";

export interface AiConfig {
  provider: string;
  model: string;
  apiKey: string;
}

export async function getAiConfig(db: Db): Promise<AiConfig | null> {
  const row = await q1<{ provider: string; model: string; api_key_enc: string }>(
    db,
    "SELECT * FROM ai_configs WHERE enabled = 1 ORDER BY created_at DESC LIMIT 1",
  );
  if (!row) return null;
  const env = await getRuntimeEnv();
  try {
    const apiKey = await decryptSecret(env.APP_SECRET ?? "", row.api_key_enc);
    return { provider: row.provider, model: row.model || defaultModel(row.provider), apiKey };
  } catch {
    return null;
  }
}

function defaultModel(provider: string): string {
  switch (provider) {
    case "anthropic":
      return "claude-sonnet-4-5";
    case "gemini":
      return "gemini-2.5-flash";
    case "openrouter":
      return "openai/gpt-4o-mini";
    default:
      return "gpt-4o-mini";
  }
}

export async function aiComplete(config: AiConfig, prompt: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    if (config.provider === "anthropic") {
      const res = await fetchFn("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": config.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: config.model, max_tokens: 300, messages: [{ role: "user", content: prompt }] }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      return data.content?.[0]?.text ?? null;
    }
    if (config.provider === "gemini") {
      const res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent?key=${config.apiKey}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return data.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
    }
    const base = config.provider === "openrouter" ? "https://openrouter.ai/api/v1" : "https://api.openai.com/v1";
    const res = await fetchFn(`${base}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 300,
        temperature: 0.2,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}

const LABELS: Classification[] = ["interested", "not-interested", "neutral", "referral", "ooo", "bounce", "unsubscribe"];

export async function aiClassifyReply(config: AiConfig, subject: string, body: string, fetchFn: typeof fetch = fetch): Promise<Classification | null> {
  const out = await aiComplete(
    config,
    `Classify this email reply into exactly one label: ${LABELS.join(", ")}.\nReply with only the label.\n\nSubject: ${subject}\n\n${body.slice(0, 2000)}`,
    fetchFn,
  );
  const label = out?.trim().toLowerCase();
  return LABELS.includes(label as Classification) ? (label as Classification) : null;
}

export async function aiDraftPersonalisation(
  config: AiConfig,
  templateBody: string,
  contextSummary: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  return aiComplete(
    config,
    `Rewrite this outreach email draft to feel personally written for the recipient, keeping every fact and the same offer. Keep it plain and honest, no hype. Recipient context: ${contextSummary}\n\nDraft:\n${templateBody}`,
    fetchFn,
  );
}
