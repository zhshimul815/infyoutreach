import type { Db } from "./db";
import { nowIso, notify, q1, run, uid } from "./db";
import { dispatchWebhookEvent } from "./webhooks-out";

/**
 * Backlink link checking (plan §10): fetch the live/target page, find the
 * owner's link, capture anchor + rel, record the check, transition status.
 */

export interface FoundLink {
  found: boolean;
  anchorText: string;
  rel: string;
  dofollow: boolean;
}

export function normaliseUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    const path = u.pathname.replace(/\/+$/, "") || "/";
    return `${u.protocol}//${u.host.replace(/^www\./, "")}${path}${u.search}`;
  } catch {
    return url.trim().replace(/\/+$/, "");
  }
}

/** Find a link to `targetUrl` (or same host+path) inside an HTML document. */
export function findLinkInHtml(html: string, targetUrl: string): FoundLink {
  const target = normaliseUrl(targetUrl);
  const anchorRe = /<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    const href = m[1].trim();
    const absolute = href.startsWith("http") ? href : href;
    if (normaliseUrl(absolute) === target) {
      const tagAttrs = m[0].slice(0, m[0].indexOf(">") + 1);
      const relMatch = /rel\s*=\s*["']([^"']*)["']/i.exec(tagAttrs);
      const rel = relMatch?.[1] ?? "";
      const anchorText = m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      return { found: true, anchorText, rel, dofollow: !/nofollow/i.test(rel) };
    }
  }
  return { found: false, anchorText: "", rel: "", dofollow: false };
}

export interface LinkRow {
  id: string;
  project_id: string;
  asset_id: string | null;
  target_page: string;
  live_url: string;
  anchor_text: string;
  status: string;
}

export async function checkLink(
  db: Db,
  link: LinkRow,
  fetchFn: typeof fetch = fetch,
): Promise<{ found: boolean; httpStatus: number | null; note: string }> {
  const pageToFetch = link.live_url || link.target_page;
  const asset = link.asset_id
    ? await q1<{ url: string }>(db, "SELECT * FROM project_assets WHERE id = ?", link.asset_id)
    : null;
  let httpStatus: number | null = null;
  let found: FoundLink = { found: false, anchorText: "", rel: "", dofollow: false };
  let note = "";
  try {
    const res = await fetchFn(pageToFetch, {
      headers: { "user-agent": "infyOutreach link checker (+https://github.com/zhshimul815/infyoutreach)" },
      redirect: "follow",
    });
    httpStatus = res.status;
    const html = await res.text();
    if (asset?.url) {
      found = findLinkInHtml(html, asset.url);
      note = found.found ? "Link found on the page." : "Page fetched, but your link is not on it.";
    } else {
      note = "No asset linked to this record — set the asset (your page) to verify the link.";
    }
    if (httpStatus >= 400) note = `Page returned HTTP ${httpStatus}.`;
  } catch (e) {
    note = `Fetch failed: ${e instanceof Error ? e.message : "network error"}`;
  }

  const wasLive = link.status === "live";
  const newStatus = found.found ? "live" : wasLive ? "lost" : link.status;
  await run(
    db,
    "INSERT INTO link_checks (id, link_id, found, anchor_text, rel, http_status, note, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    uid("lck"),
    link.id,
    found.found ? 1 : 0,
    found.anchorText,
    found.rel,
    httpStatus,
    note,
    nowIso(),
  );
  await run(
    db,
    `UPDATE links SET status = ?, anchor_text = ?, rel = ?, dofollow = ?, http_status = ?, last_checked_at = ?,
       first_seen_at = CASE WHEN ? = 1 AND first_seen_at IS NULL THEN ? ELSE first_seen_at END,
       updated_at = ? WHERE id = ?`,
    newStatus,
    found.anchorText || link.anchor_text,
    found.rel,
    found.found ? (found.dofollow ? 1 : 0) : null,
    httpStatus,
    nowIso(),
    found.found ? 1 : 0,
    nowIso(),
    nowIso(),
    link.id,
  );
  if (found.found && !wasLive) {
    await dispatchWebhookEvent(db, "link.won", { linkId: link.id, liveUrl: pageToFetch, anchor: found.anchorText });
    await notify(db, "system", "Link is live", `${pageToFetch} now links to you.`, "/app/links");
  }
  if (!found.found && wasLive) {
    await dispatchWebhookEvent(db, "link.lost", { linkId: link.id, liveUrl: pageToFetch, note });
    await notify(db, "link-lost", "Link lost", `${pageToFetch}: ${note}`, "/app/links");
    await run(
      db,
      "INSERT INTO tasks (id, title, link_id, created_at) VALUES (?, ?, ?, ?)",
      uid("tsk"),
      `Re-outreach: link lost on ${pageToFetch}`,
      link.id,
      nowIso(),
    );
  }
  return { found: found.found, httpStatus, note };
}

/** Cron sweep: re-check every monitored live/agreed link. */
export async function runLinkMonitoring(db: Db, fetchFn: typeof fetch = fetch): Promise<number> {
  const links = await (await import("./db")).q<LinkRow>(
    db,
    "SELECT * FROM links WHERE monitor = 1 AND status IN ('live','agreed','published') LIMIT 100",
  );
  let checked = 0;
  for (const link of links) {
    await checkLink(db, link, fetchFn);
    checked++;
  }
  return checked;
}
