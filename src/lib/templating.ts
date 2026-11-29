/**
 * Variable + spintax template engine.
 * - Variables: {{firstName}}, {{contact.name}}, {{custom.myField}}, with
 *   per-lead fallback values written as {{firstName|there}}.
 * - Spintax: {Hi|Hello|Hey} — deterministic per lead when a seed is given,
 *   so a re-render of the same draft produces the same email.
 */

export type TemplateContext = Record<string, unknown>;

function lookup(ctx: TemplateContext, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = ctx;
  for (const p of parts) {
    if (cur && typeof cur === "object" && p in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return undefined;
    }
  }
  return cur;
}

/** Find every {{variable}} (with optional |fallback) used in a template. */
export function extractVariables(template: string): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([^}|]+?)\s*(?:\|[^}]*)?\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template)) !== null) found.add(m[1].trim());
  return [...found];
}

/** Variables that resolve to nothing and have no fallback — blockers in review. */
export function missingVariables(template: string, ctx: TemplateContext): string[] {
  const missing: string[] = [];
  const re = /\{\{\s*([^}|]+?)\s*(\|([^}]*))?\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template)) !== null) {
    const value = lookup(ctx, m[1].trim());
    const fallback = m[3]?.trim();
    if ((value === undefined || value === null || value === "") && !fallback) missing.push(m[1].trim());
  }
  return [...new Set(missing)];
}

export function renderVariables(template: string, ctx: TemplateContext): string {
  return template.replace(/\{\{\s*([^}|]+?)\s*(\|([^}]*))?\}\}/g, (_all, path: string, _fb: string, fallback?: string) => {
    const value = lookup(ctx, path.trim());
    if (value === undefined || value === null || value === "") return (fallback ?? "").trim();
    return String(value);
  });
}

/* Deterministic PRNG (mulberry32) so spintax is stable per seed. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Expand spintax groups {a|b|c} (supports nesting). */
export function renderSpintax(template: string, rand: () => number = Math.random): string {
  let out = template;
  let guard = 0;
  // Resolve innermost groups first so nesting works.
  const innerRe = /\{([^{}]*\|[^{}]*)\}/;
  while (innerRe.test(out) && guard++ < 500) {
    out = out.replace(innerRe, (_all, inner: string) => {
      const options = inner.split("|");
      return options[Math.floor(rand() * options.length)] ?? options[0];
    });
  }
  return out;
}

export interface RenderResult {
  text: string;
  missing: string[];
}

/** Full render: spintax (seeded by lead key) then variables. */
export function renderTemplate(template: string, ctx: TemplateContext, seed = ""): RenderResult {
  const missing = missingVariables(template, ctx);
  // Protect {{variables}} (incl. {{var|fallback}}) from the spintax pass —
  // a fallback pipe is not a spintax choice.
  const protectedVars: string[] = [];
  const shielded = template.replace(/\{\{[^}]*\}\}/g, (m) => {
    protectedVars.push(m);
    return `\u0001${protectedVars.length - 1}\u0002`;
  });
  const spun = seed ? renderSpintax(shielded, seededRandom(seed)) : renderSpintax(shielded);
  const restored = spun.replace(/\u0001(\d+)\u0002/g, (_m, i: string) => protectedVars[Number(i)] ?? "");
  return { text: renderVariables(restored, ctx), missing };
}

/** Build the standard context for a contact + campaign + project. */
export function contactContext(input: {
  contact: Record<string, unknown>;
  custom?: Record<string, unknown>;
  campaign?: Record<string, unknown>;
  project?: Record<string, unknown>;
  asset?: Record<string, unknown>;
}): TemplateContext {
  const c = input.contact;
  const email = String(c.email ?? "");
  const firstName =
    (c.firstName as string) ||
    (c.first_name as string) ||
    String(c.name ?? "").trim().split(/\s+/)[0] ||
    "";
  return {
    firstName,
    name: c.name ?? "",
    email,
    website: c.website ?? "",
    domain: email.split("@")[1] ?? "",
    targetPage: input.custom?.targetPage ?? c.target_page ?? "",
    targetTitle: input.custom?.targetTitle ?? "",
    brokenUrl: input.custom?.brokenUrl ?? "",
    anchor: input.custom?.anchor ?? "",
    pitchIdea: input.custom?.pitchIdea ?? "",
    custom: input.custom ?? {},
    contact: c,
    campaign: input.campaign ?? {},
    project: input.project ?? {},
    asset: input.asset ?? {},
    yourPage: input.asset?.url ?? "",
    yourPageTitle: input.asset?.title ?? "",
  };
}

/* ------------------------------------------------------------------ */
/* Spam-content check (plan §7)                                        */
/* ------------------------------------------------------------------ */

export const SPAM_TRIGGER_WORDS = [
  "free money", "guaranteed", "act now", "limited time", "click here", "buy now",
  "risk-free", "no obligation", "winner", "congratulations you", "earn $",
  "make money fast", "double your", "100% free", "urgent!!!", "viagra", "crypto giveaway",
];

export interface SpamCheckResult {
  score: number; // 0 = clean, higher = riskier
  warnings: string[];
}

export function spamCheck(subject: string, body: string): SpamCheckResult {
  const warnings: string[] = [];
  let score = 0;
  const lower = `${subject}\n${body}`.toLowerCase();
  for (const w of SPAM_TRIGGER_WORDS) {
    if (lower.includes(w)) {
      score += 2;
      warnings.push(`Spam-trigger phrase: "${w}"`);
    }
  }
  const links = (body.match(/https?:\/\//g) ?? []).length;
  if (links > 3) {
    score += 2;
    warnings.push(`${links} links in one email — keep cold outreach to 1–2.`);
  }
  if (/bit\.ly|tinyurl|t\.co\/|goo\.gl/.test(lower)) {
    score += 3;
    warnings.push("URL shortener detected — use the real URL.");
  }
  const shout = (subject.match(/[A-Z]/g) ?? []).length;
  if (subject.length > 4 && shout / Math.max(subject.length, 1) > 0.6) {
    score += 2;
    warnings.push("Subject is mostly ALL CAPS.");
  }
  if ((subject.match(/!/g) ?? []).length > 1 || (body.match(/!!!/g) ?? []).length > 0) {
    score += 1;
    warnings.push("Excessive exclamation marks.");
  }
  const images = (body.match(/<img/gi) ?? []).length;
  if (images > 0 && body.replace(/<[^>]+>/g, "").trim().length < 200) {
    score += 2;
    warnings.push("Image-heavy with very little text — poor deliverability and accessibility.");
  }
  return { score, warnings };
}

/** Plain-text version of an HTML-ish body: keeps line breaks, strips tags. */
export function toPlainText(body: string): string {
  if (!/<[a-z][\s\S]*>/i.test(body)) return body.trim();
  return body
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, "$2 ($1)")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
