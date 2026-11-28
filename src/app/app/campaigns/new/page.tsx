import { getDb, q } from "@/lib/db";
import { CAMPAIGN_TYPES } from "@/lib/campaign-types";
import { TEMPLATE_PACK } from "@/lib/template-packs";
import { CampaignBuilder } from "./builder";

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { project } = await searchParams;
  const db = await getDb();
  const projects = await q<{ id: string; name: string }>(db, "SELECT id, name FROM projects ORDER BY name");
  const lists = await q<{ id: string; name: string }>(db, "SELECT id, name FROM lists ORDER BY name");
  const assets = await q<{ id: string; title: string; url: string; project_id: string }>(
    db,
    "SELECT id, title, url, project_id FROM project_assets ORDER BY created_at",
  );
  const mailboxes = await q<{ id: string; label: string; email: string; kind: string; provider_kind: string | null }>(
    db,
    `SELECT m.id, m.label, m.email, m.kind, p.kind AS provider_kind FROM mailboxes m
     LEFT JOIN providers p ON p.id = m.provider_id WHERE m.status = 'active' ORDER BY m.created_at`,
  );
  return (
    <CampaignBuilder
      types={CAMPAIGN_TYPES.map((t) => ({ id: t.id, label: t.label, family: t.family, description: t.description, pipeline: t.pipeline }))}
      pack={TEMPLATE_PACK.map((t) => ({ campaignType: t.campaignType, name: t.name, subject: t.subject, body: t.body, isFollowUp: !!t.isFollowUp }))}
      projects={projects}
      lists={lists}
      assets={assets}
      mailboxes={mailboxes}
      defaultProject={project ?? ""}
    />
  );
}
