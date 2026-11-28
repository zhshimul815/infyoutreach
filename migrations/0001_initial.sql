-- infyOutreach initial schema (plan §13). Applied by wrangler on deploy and
-- by the local Node fallback adapter (tests / local dev) verbatim.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'member', -- owner | admin | member | reviewer
  totp_secret TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, -- sha256 of the session token
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  user_agent TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS team_invites (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  project_id TEXT, -- set for reviewer invites (scoped access)
  token_hash TEXT NOT NULL,
  invited_by TEXT,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website TEXT DEFAULT '',
  description TEXT DEFAULT '',
  brand_name TEXT DEFAULT '', -- white-label report branding
  brand_logo_url TEXT DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_assets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  url TEXT NOT NULL,
  title TEXT DEFAULT '',
  description TEXT DEFAULT '',
  preferred_anchors TEXT DEFAULT '', -- JSON array of strings
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT DEFAULT '',
  first_name TEXT DEFAULT '',
  website TEXT DEFAULT '',
  company TEXT DEFAULT '',
  role_title TEXT DEFAULT '',
  custom TEXT NOT NULL DEFAULT '{}', -- JSON: typed custom fields incl. prospect fields
  status TEXT NOT NULL DEFAULT 'active', -- active | suppressed | bounced | unsubscribed
  verification_status TEXT NOT NULL DEFAULT 'unknown', -- valid | risky | invalid | unknown
  verification_reason TEXT DEFAULT '',
  last_contacted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contacts_domain ON contacts(email);

CREATE TABLE IF NOT EXISTS contact_fields (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'text', -- text | url | number | date | select
  options TEXT DEFAULT '', -- JSON array for select
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS list_contacts (
  list_id TEXT NOT NULL REFERENCES lists(id),
  contact_id TEXT NOT NULL REFERENCES contacts(id),
  added_at TEXT NOT NULL,
  PRIMARY KEY (list_id, contact_id)
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS contact_tags (
  contact_id TEXT NOT NULL REFERENCES contacts(id),
  tag_id TEXT NOT NULL REFERENCES tags(id),
  PRIMARY KEY (contact_id, tag_id)
);

CREATE TABLE IF NOT EXISTS segments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  filter_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suppressions (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL, -- unsubscribe | hard-bounce | complaint | manual | cooldown
  source TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS providers (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL, -- resend | ses | brevo | mailersend | cloudflare
  label TEXT NOT NULL,
  config_enc TEXT NOT NULL DEFAULT '', -- AES-GCM encrypted JSON credentials
  webhook_secret_enc TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mailboxes (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  email TEXT NOT NULL,
  kind TEXT NOT NULL, -- gmail | outlook | smtp | provider
  provider_id TEXT REFERENCES providers(id),
  credentials_enc TEXT NOT NULL DEFAULT '', -- encrypted OAuth tokens / SMTP creds
  signature TEXT DEFAULT '',
  daily_cap INTEGER NOT NULL DEFAULT 40,
  hourly_cap INTEGER NOT NULL DEFAULT 10,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  window_start TEXT NOT NULL DEFAULT '08:00',
  window_end TEXT NOT NULL DEFAULT '18:00',
  weekdays_only INTEGER NOT NULL DEFAULT 0,
  ramp_up INTEGER NOT NULL DEFAULT 0,
  ramp_started_at TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active | paused | error
  health_note TEXT DEFAULT '',
  poll_cursor TEXT DEFAULT '', -- Gmail historyId / Graph delta / IMAP uid cursor
  sent_today INTEGER NOT NULL DEFAULT 0,
  sent_today_date TEXT DEFAULT '',
  bounce_count INTEGER NOT NULL DEFAULT 0,
  complaint_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'custom',
  status TEXT NOT NULL DEFAULT 'draft', -- draft | scheduled | sending | paused | finished
  mailbox_ids TEXT NOT NULL DEFAULT '[]', -- JSON array, rotation pool
  list_id TEXT,
  asset_id TEXT,
  track_opens INTEGER NOT NULL DEFAULT 0,
  track_clicks INTEGER NOT NULL DEFAULT 0,
  daily_cap INTEGER,
  scheduled_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaign_steps (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  position INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'email', -- email | task
  subject TEXT DEFAULT '',
  body TEXT DEFAULT '',
  delay_business_days INTEGER NOT NULL DEFAULT 0,
  condition TEXT NOT NULL DEFAULT 'no-reply', -- no-reply | always | opened
  task_label TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaign_variants (
  id TEXT PRIMARY KEY,
  step_id TEXT NOT NULL REFERENCES campaign_steps(id),
  label TEXT NOT NULL DEFAULT 'A',
  subject TEXT DEFAULT '',
  body TEXT DEFAULT '',
  weight INTEGER NOT NULL DEFAULT 1,
  sent INTEGER NOT NULL DEFAULT 0,
  replies INTEGER NOT NULL DEFAULT 0,
  is_winner INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS campaign_leads (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  contact_id TEXT NOT NULL REFERENCES contacts(id),
  status TEXT NOT NULL DEFAULT 'draft',
  -- draft | pending-review | approved | queued | sending | sent | replied | bounced |
  -- dead | dropped | skipped | completed | paused-ooo | unsubscribed
  current_step INTEGER NOT NULL DEFAULT 0,
  variant_id TEXT,
  custom TEXT NOT NULL DEFAULT '{}', -- per-lead fields for the campaign type
  personal_subject TEXT, -- handcrafted / review-edited subject (NULL = use step template)
  personal_body TEXT,
  outcome TEXT DEFAULT '', -- pipeline stage (plan §8.3)
  drop_reason TEXT DEFAULT '',
  next_step_at TEXT,
  last_sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (campaign_id, contact_id)
);
CREATE INDEX IF NOT EXISTS idx_leads_campaign ON campaign_leads(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_leads_next ON campaign_leads(next_step_at, status);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  campaign_id TEXT,
  campaign_lead_id TEXT,
  step_position INTEGER,
  mailbox_id TEXT,
  contact_id TEXT,
  direction TEXT NOT NULL DEFAULT 'outbound', -- outbound | inbound
  to_email TEXT DEFAULT '',
  from_email TEXT DEFAULT '',
  subject TEXT DEFAULT '',
  body_text TEXT DEFAULT '',
  body_html TEXT DEFAULT '',
  provider TEXT DEFAULT '',
  provider_message_id TEXT DEFAULT '',
  thread_key TEXT DEFAULT '', -- gmail threadId / graph conversationId / message-id chain
  in_reply_to TEXT DEFAULT '',
  idempotency_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'queued',
  -- queued | sending | sent | delivered | bounced-hard | bounced-soft | failed | received
  error TEXT DEFAULT '',
  classification TEXT DEFAULT '', -- interested | not-interested | neutral | referral | ooo | bounce | unsubscribe
  snoozed_until TEXT,
  assigned_to TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_lead ON messages(campaign_lead_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_key);

CREATE TABLE IF NOT EXISTS message_events (
  id TEXT PRIMARY KEY,
  message_id TEXT,
  contact_id TEXT,
  campaign_id TEXT,
  kind TEXT NOT NULL, -- queued|sent|delivered|open|click|reply|bounce-hard|bounce-soft|complaint|unsubscribe|note|task|outcome|link
  detail TEXT DEFAULT '',
  actor TEXT DEFAULT '', -- user id or 'system'
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_contact ON message_events(contact_id, created_at);

CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  thread_key TEXT NOT NULL UNIQUE,
  campaign_id TEXT,
  contact_id TEXT,
  mailbox_id TEXT,
  subject TEXT DEFAULT '',
  last_message_at TEXT,
  unread INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open', -- open | snoozed | closed
  assigned_to TEXT,
  classification TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  contact_id TEXT,
  campaign_id TEXT,
  author TEXT DEFAULT '',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  contact_id TEXT,
  campaign_id TEXT,
  link_id TEXT,
  due_at TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  campaign_type TEXT DEFAULT 'custom',
  subject TEXT DEFAULT '',
  body TEXT DEFAULT '',
  personalise_note TEXT DEFAULT '',
  is_builtin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  asset_id TEXT,
  contact_id TEXT,
  campaign_id TEXT,
  target_page TEXT NOT NULL DEFAULT '',
  live_url TEXT NOT NULL DEFAULT '',
  anchor_text TEXT DEFAULT '',
  rel TEXT DEFAULT '',
  dofollow INTEGER,
  status TEXT NOT NULL DEFAULT 'prospect',
  -- prospect | pitched | agreed | published | live | lost
  http_status INTEGER,
  first_seen_at TEXT,
  last_checked_at TEXT,
  monitor INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS link_checks (
  id TEXT PRIMARY KEY,
  link_id TEXT NOT NULL REFERENCES links(id),
  found INTEGER NOT NULL DEFAULT 0,
  anchor_text TEXT DEFAULT '',
  rel TEXT DEFAULT '',
  http_status INTEGER,
  note TEXT DEFAULT '',
  checked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  range_from TEXT DEFAULT '',
  range_to TEXT DEFAULT '',
  share_token_hash TEXT,
  share_expires_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  events TEXT NOT NULL DEFAULT '[]', -- JSON array of event names
  secret_enc TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL,
  event TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | delivered | failed
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  kind TEXT NOT NULL, -- reply | link-lost | bounce-spike | system
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  link TEXT DEFAULT '',
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity TEXT DEFAULT '',
  entity_id TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_configs (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL, -- openai | anthropic | gemini | openrouter
  model TEXT DEFAULT '',
  api_key_enc TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS verification_results (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL,
  checks TEXT NOT NULL DEFAULT '{}',
  reason TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS import_jobs (
  id TEXT PRIMARY KEY,
  filename TEXT DEFAULT '',
  source TEXT DEFAULT 'csv', -- csv | paste | sheets | ahrefs | semrush | moz | buzzstream | pitchbox | instantly
  total INTEGER NOT NULL DEFAULT 0,
  imported INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  invalid INTEGER NOT NULL DEFAULT 0,
  report TEXT DEFAULT '', -- JSON summary incl. invalid rows
  undone INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS send_jobs (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  campaign_id TEXT NOT NULL,
  campaign_lead_id TEXT NOT NULL,
  step_position INTEGER NOT NULL,
  mailbox_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | processing | done | failed | dead
  attempts INTEGER NOT NULL DEFAULT 0,
  scheduled_for TEXT NOT NULL,
  last_error TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_due ON send_jobs(status, scheduled_for);
