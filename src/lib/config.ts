/**
 * Central branding + instance config. Every user-facing name in the product
 * flows from here, so a rename is a one-line change (owner decision).
 * APP_NAME can be overridden with the APP_NAME env var / wrangler var.
 */
export const APP_NAME = process.env.APP_NAME || process.env.NEXT_PUBLIC_APP_NAME || "infyOutreach";
export const APP_SLUG = "infyoutreach";
export const APP_TAGLINE = "Self-hosted cold outreach with backlink outreach built in.";
export const APP_VERSION = "2.0.0";

export function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000";
}

/** Providers whose terms prohibit unsolicited cold outreach (plan §5.2). */
export const API_PROVIDER_TERMS_WARNING =
  "This provider prohibits unsolicited email in its terms — the account risk is yours.";

export const LIMITS = {
  defaultDailyCap: 40,
  defaultHourlyCap: 10,
  hardDailyCeiling: 500,
  defaultContactCooldownDays: 30,
  bouncePauseThresholdPct: 4,
  maxImportRows: 10000,
  maxDiscoveryUrlsPerRun: 25,
} as const;
