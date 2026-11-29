import { getDb, q, q1 } from "@/lib/db";
import { renderLeadEmail } from "@/lib/engine";
import { contactContext, renderTemplate, spamCheck } from "@/lib/templating";
import { parseJson } from "@/lib/rows";
import type { CampaignLeadRow, CampaignRow, ContactRow, StepRow } from "@/lib/rows";
import { ReviewQueue, type ReviewItem } from "./review-queue";

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const { campaign: campaignFilter } = await searchParams;
  const db = await getDb();
  const campaigns = await q<{ id: string; name: string }>(db, "SELECT id, name FROM campaigns ORDER BY updated_at DESC");
  const leads = await q<CampaignLeadRow & { campaign_name: string }>(
    db,
    `SELECT cl.*, c.name AS campaign_name FROM campaign_leads cl JOIN campaigns c ON c.id = cl.campaign_id
     WHERE cl.status = 'pending-review' ${campaignFilter ? "AND cl.campaign_id = ?" : ""} ORDER BY cl.created_at LIMIT 200`,
    ...(campaignFilter ? [campaignFilter] : []),
  );
  const items: ReviewItem[] = [];
  for (const lead of leads) {
    const campaign = await q1<CampaignRow>(db, "SELECT * FROM campaigns WHERE id = ?", lead.campaign_id);
    const contact = await q1<ContactRow>(db, "SELECT * FROM contacts WHERE id = ?", lead.contact_id);
    if (!campaign || !contact) continue;
    const step = await q1<StepRow>(
      db,
      "SELECT * FROM campaign_steps WHERE campaign_id = ? AND position = ?",
      campaign.id,
      lead.current_step,
    );
    let subject = "";
    let body = "";
    let missing: string[] = [];
    if (step) {
      const rendered = await renderLeadEmail(db, campaign, lead, step);
      subject = rendered.subject;
      body = rendered.body;
      missing = rendered.missing;
    } else {
      const ctx = contactContext({ contact: contact as unknown as Record<string, unknown> });
      void renderTemplate;
      void ctx;
    }
    items.push({
      leadId: lead.id,
      campaignId: campaign.id,
      campaignName: lead.campaign_name,
      email: contact.email,
      name: contact.name,
      website: contact.website,
      subject,
      body,
      custom: { ...parseJson<Record<string, unknown>>(contact.custom, {}), ...parseJson<Record<string, unknown>>(lead.custom, {}) },
      spam: spamCheck(subject, body),
      missingVars: [...new Set(missing)],
    });
  }
  return <ReviewQueue items={items} campaigns={campaigns} activeCampaign={campaignFilter ?? ""} />;
}
