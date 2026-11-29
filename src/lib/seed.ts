import type { Db } from "./db";
import { nowIso, q1, run, uid } from "./db";
import { createUser } from "./auth";
import { TEMPLATE_PACK } from "./template-packs";

/**
 * Demo seed — only runs when INFYOUTREACH_DEMO=1 (local dev / e2e).
 * Creates an owner, a demo project with an asset, contacts, a campaign with
 * a two-step sequence, an SMTP mailbox pointing at a local test server
 * (INFYOUTREACH_DEMO_SMTP_PORT, default 2525), a link record and an inbox
 * thread, so every core workflow can be exercised end to end locally.
 */
export async function seedDemo(db: Db): Promise<void> {
  const existing = await q1(db, "SELECT id FROM users LIMIT 1");
  if (existing) return;

  const ownerId = await createUser(db, "demo@infyoutreach.local", "Demo Owner", "demo-password-123", "owner");

  const projectId = uid("prj");
  await run(
    db,
    "INSERT INTO projects (id, name, website, description, brand_name, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    projectId,
    "Demo Site",
    "https://example.com",
    "A demo project for trying infyOutreach locally.",
    "Demo Brand",
    ownerId,
    nowIso(),
    nowIso(),
  );
  const assetId = uid("ast");
  const assetUrl = process.env.INFYOUTREACH_DEMO_ASSET_URL || "http://127.0.0.1:8899/my-guide";
  await run(
    db,
    "INSERT INTO project_assets (id, project_id, url, title, description, preferred_anchors, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    assetId,
    projectId,
    assetUrl,
    "The Complete Guide to Local SEO",
    "A practical guide with checked, dated numbers.",
    JSON.stringify(["local SEO guide", "complete guide to local SEO"]),
    nowIso(),
  );

  const smtpPort = process.env.INFYOUTREACH_DEMO_SMTP_PORT || "2525";
  const mailboxId = uid("mbx");
  await run(
    db,
    `INSERT INTO mailboxes (id, label, email, kind, credentials_enc, signature, daily_cap, hourly_cap, timezone, window_start, window_end, weekdays_only, status, created_at)
     VALUES (?, ?, ?, 'smtp', ?, ?, 40, 10, 'UTC', '00:00', '23:59', 0, 'active', ?)`,
    mailboxId,
    "Demo mailbox (local SMTP)",
    "demo@example.com",
    JSON.stringify({
      host: "127.0.0.1",
      port: smtpPort,
      secure: "false",
      username: "demo@example.com",
      password: "demo-app-password",
      imapHost: "",
      imapPort: "993",
    }),
    "Demo Owner\nDemo Site",
    nowIso(),
  );

  const listId = uid("lst");
  await run(db, "INSERT INTO lists (id, name, description, created_at) VALUES (?, ?, ?, ?)", listId, "Demo prospects", "Seeded demo list", nowIso());

  const contacts: Array<{ email: string; name: string; website: string; status?: string }> = [
    { email: "editor@blogone.test", name: "Erin Editor", website: "https://blogone.test" },
    { email: "marc@resourcedesk.test", name: "Marc Curator", website: "https://resourcedesk.test" },
    { email: "bad-address@invalid-domain-xyz.test", name: "Bad Address", website: "" },
  ];
  const contactIds: string[] = [];
  for (const c of contacts) {
    const id = uid("ctc");
    contactIds.push(id);
    await run(
      db,
      `INSERT INTO contacts (id, email, name, first_name, website, custom, status, verification_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', 'valid', ?, ?)`,
      id,
      c.email,
      c.name,
      c.name.split(" ")[0],
      c.website,
      JSON.stringify({ targetPage: "http://127.0.0.1:8899/blog/post", targetTitle: "10 Local SEO Tips", pageTopic: "local SEO" }),
      nowIso(),
      nowIso(),
    );
    await run(db, "INSERT INTO list_contacts (list_id, contact_id, added_at) VALUES (?, ?, ?)", listId, id, nowIso());
  }

  const campaignId = uid("cmp");
  await run(
    db,
    `INSERT INTO campaigns (id, project_id, name, type, status, mailbox_ids, list_id, asset_id, track_opens, track_clicks, created_by, created_at, updated_at)
     VALUES (?, ?, ?, 'broken-link', 'draft', ?, ?, ?, 0, 0, ?, ?, ?)`,
    campaignId,
    projectId,
    "Demo broken-link campaign",
    JSON.stringify([mailboxId]),
    listId,
    assetId,
    ownerId,
    nowIso(),
    nowIso(),
  );
  const pack = TEMPLATE_PACK.find((t) => t.campaignType === "broken-link") ?? TEMPLATE_PACK[0];
  const step1 = uid("stp");
  await run(
    db,
    "INSERT INTO campaign_steps (id, campaign_id, position, kind, subject, body, delay_business_days, condition, created_at) VALUES (?, ?, 0, 'email', ?, ?, 0, 'no-reply', ?)",
    step1,
    campaignId,
    pack.subject,
    pack.body,
    nowIso(),
  );
  const bump = TEMPLATE_PACK.find((t) => t.isFollowUp) ?? TEMPLATE_PACK[0];
  await run(
    db,
    "INSERT INTO campaign_steps (id, campaign_id, position, kind, subject, body, delay_business_days, condition, created_at) VALUES (?, ?, 1, 'email', ?, ?, 3, 'no-reply', ?)",
    uid("stp"),
    campaignId,
    bump.subject,
    bump.body,
    nowIso(),
  );
  for (const contactId of contactIds) {
    await run(
      db,
      `INSERT INTO campaign_leads (id, campaign_id, contact_id, status, custom, outcome, created_at, updated_at)
       VALUES (?, ?, ?, 'pending-review', ?, 'prospect', ?, ?)`,
      uid("led"),
      campaignId,
      contactId,
      JSON.stringify({ brokenUrl: "https://old-tool.test/guide", brokenLabel: "the old SEO tool guide" }),
      nowIso(),
      nowIso(),
    );
  }

  // A link record ready for verification against the local demo web server.
  await run(
    db,
    `INSERT INTO links (id, project_id, asset_id, contact_id, campaign_id, target_page, live_url, anchor_text, status, monitor, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', 'agreed', 1, ?, ?)`,
    uid("lnk"),
    projectId,
    assetId,
    contactIds[0],
    campaignId,
    "http://127.0.0.1:8899/blog/post",
    "http://127.0.0.1:8899/blog/post",
    nowIso(),
    nowIso(),
  );

  // An inbox thread, as if a reply had been polled.
  const threadKey = uid("thr");
  await run(
    db,
    `INSERT INTO messages (id, campaign_id, contact_id, direction, from_email, subject, body_text, thread_key, status, classification, created_at)
     VALUES (?, ?, ?, 'inbound', ?, ?, ?, ?, 'received', 'interested', ?)`,
    uid("msg"),
    campaignId,
    contactIds[1],
    contacts[1].email,
    "Re: A resource for your local SEO page",
    "Hi — thanks for flagging that. The page looks useful; send me the exact link and anchor you'd suggest and I'll add it this week.",
    threadKey,
    nowIso(),
  );
  await run(
    db,
    "INSERT INTO threads (id, thread_key, campaign_id, contact_id, mailbox_id, subject, last_message_at, unread, classification) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'interested')",
    uid("thr"),
    threadKey,
    campaignId,
    contactIds[1],
    mailboxId,
    "Re: A resource for your local SEO page",
    nowIso(),
  );

  // Built-in template pack rows (visible in the Templates library).
  for (const t of TEMPLATE_PACK) {
    await run(
      db,
      "INSERT INTO templates (id, name, campaign_type, subject, body, personalise_note, is_builtin, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)",
      uid("tpl"),
      t.name,
      t.campaignType,
      t.subject,
      t.body,
      t.personaliseNote,
      nowIso(),
    );
  }
}
