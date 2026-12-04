-- infyOutreach v2: FoxReach-parity additions. Additive only; 0001 untouched.
ALTER TABLE mailboxes ADD COLUMN warmup_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mailboxes ADD COLUMN warmup_started_at TEXT;
ALTER TABLE mailboxes ADD COLUMN last_warmup_at TEXT;
ALTER TABLE mailboxes ADD COLUMN health_score INTEGER NOT NULL DEFAULT 100;
ALTER TABLE mailboxes ADD COLUMN auto_paused_reason TEXT DEFAULT '';
ALTER TABLE campaigns ADD COLUMN tracking_domain TEXT DEFAULT '';
ALTER TABLE campaigns ADD COLUMN send_time_mode TEXT NOT NULL DEFAULT 'mailbox-window';
CREATE TABLE IF NOT EXISTS tracking_domains (
  id TEXT PRIMARY KEY, domain TEXT NOT NULL UNIQUE, mailbox_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending', dns_note TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS warmup_events (
  id TEXT PRIMARY KEY, mailbox_id TEXT NOT NULL, peer_mailbox_id TEXT,
  kind TEXT NOT NULL DEFAULT 'exchange', subject TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'scheduled',
  simulated_open INTEGER NOT NULL DEFAULT 0, simulated_reply INTEGER NOT NULL DEFAULT 0,
  note TEXT DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_warmup_mailbox ON warmup_events(mailbox_id, created_at);
CREATE TABLE IF NOT EXISTS enrichment_configs (
  id TEXT PRIMARY KEY, provider TEXT NOT NULL, api_key_enc TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assistant_requests (
  id TEXT PRIMARY KEY, user_id TEXT, kind TEXT NOT NULL, prompt TEXT DEFAULT '',
  result TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'done', created_at TEXT NOT NULL
);
ALTER TABLE ai_configs ADD COLUMN base_url TEXT DEFAULT '';
ALTER TABLE ai_configs ADD COLUMN workspace_id TEXT;
UPDATE ai_configs SET enabled = 1;
