/**
 * URL-list prospect discovery (plan §6.4): fetch a page, extract contact
 * emails, contact-page links and social profiles for human review.
 * Best-effort HTML scanning — no headless browser, per-run caps apply.
 */

export interface DiscoveryResult {
  url: string;
  ok: boolean;
  title: string;
  emails: string[];
  contactPage: string;
  socials: string[];
  error?: string;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const SOCIAL_HOSTS = ["twitter.com", "x.com", "linkedin.com", "facebook.com", "instagram.com", "youtube.com", "github.com"];

export function extractFromHtml(html: string, pageUrl: string): Omit<DiscoveryResult, "url" | "ok"> {
  const title = (/<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1] ?? "").trim();
  const mailtos = [...html.matchAll(/mailto:([^"'?]+)/gi)].map((m) => m[1]);
  const plain = [...(html.replace(/<[^>]+>/g, " ").match(EMAIL_RE) ?? [])];
  const emails = [...new Set([...mailtos, ...plain].map((e) => e.toLowerCase()))]
    .filter((e) => !/\.(png|jpg|jpeg|gif|webp|svg)$/.test(e) && !e.includes("example."))
    .slice(0, 10);
  const hrefs = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  let contactPage = "";
  const socials = new Set<string>();
  for (const href of hrefs) {
    if (!contactPage && /contact|about|write-for-us|guest/i.test(href)) {
      try {
        contactPage = new URL(href, pageUrl).toString();
      } catch {
        /* relative junk */
      }
    }
    if (SOCIAL_HOSTS.some((h) => href.includes(h))) socials.add(href);
  }
  return { title, emails, contactPage, socials: [...socials].slice(0, 8) };
}

export async function discoverUrl(url: string, fetchFn: typeof fetch = fetch): Promise<DiscoveryResult> {
  try {
    const res = await fetchFn(url, {
      headers: { "user-agent": "infyOutreach prospect research (+https://github.com/zhshimul815/infyoutreach)" },
      redirect: "follow",
    });
    if (!res.ok) return { url, ok: false, title: "", emails: [], contactPage: "", socials: [], error: `HTTP ${res.status}` };
    const html = await res.text();
    return { url, ok: true, ...extractFromHtml(html, url) };
  } catch (e) {
    return { url, ok: false, title: "", emails: [], contactPage: "", socials: [], error: e instanceof Error ? e.message : "fetch failed" };
  }
}
