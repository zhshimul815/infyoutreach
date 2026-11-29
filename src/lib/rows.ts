/** Row shapes for the main tables (D1 returns plain objects). */

export interface MailboxRow {
  id: string;
  label: string;
  email: string;
  kind: "gmail" | "outlook" | "smtp" | "provider";
  provider_id: string | null;
  credentials_enc: string;
  signature: string;
  daily_cap: number;
  hourly_cap: number;
  timezone: string;
  window_start: string;
  window_end: string;
  weekdays_only: number;
  ramp_up: number;
  ramp_started_at: string | null;
  status: string;
  health_note: string;
  poll_cursor: string;
  sent_today: number;
  sent_today_date: string;
  bounce_count: number;
  complaint_count: number;
  created_at: string;
}

export interface ProviderRow {
  id: string;
  kind: "resend" | "ses" | "brevo" | "mailersend" | "cloudflare";
  label: string;
  config_enc: string;
  webhook_secret_enc: string;
  status: string;
  created_at: string;
}

export interface ContactRow {
  id: string;
  email: string;
  name: string;
  first_name: string;
  website: string;
  company: string;
  role_title: string;
  custom: string;
  status: string;
  verification_status: string;
  verification_reason: string;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignRow {
  id: string;
  project_id: string | null;
  name: string;
  type: string;
  status: string;
  mailbox_ids: string;
  list_id: string | null;
  asset_id: string | null;
  track_opens: number;
  track_clicks: number;
  daily_cap: number | null;
  scheduled_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignLeadRow {
  id: string;
  campaign_id: string;
  contact_id: string;
  status: string;
  current_step: number;
  variant_id: string | null;
  custom: string;
  personal_subject: string | null;
  personal_body: string | null;
  outcome: string;
  drop_reason: string;
  next_step_at: string | null;
  last_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StepRow {
  id: string;
  campaign_id: string;
  position: number;
  kind: string;
  subject: string;
  body: string;
  delay_business_days: number;
  condition: string;
  task_label: string;
  created_at: string;
}

export interface MessageRow {
  id: string;
  campaign_id: string | null;
  campaign_lead_id: string | null;
  step_position: number | null;
  mailbox_id: string | null;
  contact_id: string | null;
  direction: string;
  to_email: string;
  from_email: string;
  subject: string;
  body_text: string;
  body_html: string;
  provider: string;
  provider_message_id: string;
  thread_key: string;
  in_reply_to: string;
  status: string;
  error: string;
  classification: string;
  created_at: string;
  sent_at: string | null;
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
