/**
 * Built-in email verification checks (plan §6.3) — free, no external service:
 * syntax, disposable domains, role accounts, MX lookup (DNS-over-HTTPS).
 * Deep verification is BYOK via a generic HTTP verifier adapter.
 */

export type VerificationStatus = "valid" | "risky" | "invalid" | "unknown";

export interface VerificationResult {
  email: string;
  status: VerificationStatus;
  checks: {
    syntax: boolean;
    disposable: boolean;
    roleAccount: boolean;
    mxFound: boolean | null; // null = not checked (offline / not requested)
    catchAll: boolean | null; // reserved: cannot be determined without SMTP probing
  };
  reason: string;
}

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com",
  "throwawaymail.com", "yopmail.com", "sharklasers.com", "getnada.com",
  "temp-mail.org", "maildrop.cc", "dispostable.com", "fakeinbox.com",
  "trashmail.com", "mailnesia.com", "mintemail.com", "mohmal.com",
]);

const ROLE_PREFIXES = new Set([
  "info", "support", "admin", "sales", "contact", "hello", "office", "team",
  "help", "service", "services", "enquiries", "inquiries", "webmaster",
  "postmaster", "abuse", "noreply", "no-reply", "marketing", "press", "hr",
  "jobs", "careers", "billing", "accounts",
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function emailSyntaxValid(email: string): boolean {
  if (!EMAIL_RE.test(email)) return false;
  if (email.length > 254) return false;
  const [local, domain] = email.split("@");
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (domain.startsWith("-") || domain.endsWith("-") || domain.includes("..")) return false;
  return true;
}

export function emailDomain(email: string): string {
  return (email.split("@")[1] ?? "").toLowerCase();
}

export function isRoleAccount(email: string): boolean {
  const local = (email.split("@")[0] ?? "").toLowerCase().split("+")[0];
  return ROLE_PREFIXES.has(local);
}

export function isDisposable(email: string): boolean {
  return DISPOSABLE_DOMAINS.has(emailDomain(email));
}

/** MX lookup via Cloudflare DNS-over-HTTPS. Returns null when lookup fails. */
export async function lookupMx(domain: string, fetchFn: typeof fetch = fetch): Promise<boolean | null> {
  try {
    const res = await fetchFn(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, {
      headers: { accept: "application/dns-json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { Answer?: Array<{ type: number }> };
    return Array.isArray(data.Answer) && data.Answer.some((a) => a.type === 15);
  } catch {
    return null;
  }
}

export async function verifyEmail(
  email: string,
  opts: { checkMx?: boolean; fetchFn?: typeof fetch } = {},
): Promise<VerificationResult> {
  const clean = email.trim().toLowerCase();
  const syntax = emailSyntaxValid(clean);
  const disposable = isDisposable(clean);
  const roleAccount = isRoleAccount(clean);
  let mxFound: boolean | null = null;
  if (syntax && opts.checkMx) mxFound = await lookupMx(emailDomain(clean), opts.fetchFn);

  let status: VerificationStatus;
  let reason: string;
  if (!syntax) {
    status = "invalid";
    reason = "Email address fails syntax checks.";
  } else if (disposable) {
    status = "invalid";
    reason = "Disposable email domain — will not reach a real inbox.";
  } else if (mxFound === false) {
    status = "invalid";
    reason = "Domain has no MX records — it cannot receive email.";
  } else if (roleAccount) {
    status = "risky";
    reason = "Role account (info@, support@…) — lower reply rates, still deliverable.";
  } else if (mxFound === null && opts.checkMx) {
    status = "unknown";
    reason = "MX lookup could not be completed.";
  } else {
    status = "valid";
    reason = mxFound ? "Syntax OK and domain accepts email (MX found)." : "Syntax OK.";
  }
  return {
    email: clean,
    status,
    checks: { syntax, disposable, roleAccount, mxFound, catchAll: null },
    reason,
  };
}

/**
 * BYOK deep verification: POSTs {email} to the user's verifier endpoint and
 * reads a normalised status. Works with any verifier that returns
 * {status|result|state: "valid|risky|invalid|unknown"}-shaped JSON.
 */
export async function verifyEmailDeep(
  email: string,
  endpoint: string,
  apiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<VerificationStatus> {
  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) return "unknown";
    const data = (await res.json()) as Record<string, unknown>;
    const raw = String(data.status ?? data.result ?? data.state ?? "").toLowerCase();
    if (["valid", "deliverable", "ok"].includes(raw)) return "valid";
    if (["risky", "catch-all", "catch_all", "accept-all", "unknown"].includes(raw)) return "risky";
    if (["invalid", "undeliverable", "bad"].includes(raw)) return "invalid";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/* ------------------------------------------------------------------ */
/* Dedupe helpers (plan §6.1/§6.2)                                     */
/* ------------------------------------------------------------------ */

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Group rows by normalised email; returns kept rows + duplicate rows. */
export function dedupeByEmail<T extends { email: string }>(rows: T[]): { kept: T[]; duplicates: T[] } {
  const seen = new Set<string>();
  const kept: T[] = [];
  const duplicates: T[] = [];
  for (const row of rows) {
    const key = normaliseEmail(row.email);
    if (seen.has(key)) duplicates.push(row);
    else {
      seen.add(key);
      kept.push(row);
    }
  }
  return { kept, duplicates };
}

/** First row per registrable-ish domain (exact host match after www strip). */
export function dedupeByDomain<T extends { email: string }>(rows: T[]): { kept: T[]; duplicates: T[] } {
  const seen = new Set<string>();
  const kept: T[] = [];
  const duplicates: T[] = [];
  for (const row of rows) {
    const key = emailDomain(row.email).replace(/^www\./, "");
    if (seen.has(key)) duplicates.push(row);
    else {
      seen.add(key);
      kept.push(row);
    }
  }
  return { kept, duplicates };
}
