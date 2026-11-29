/** Campaign types (plan §8.1): each with its lead fields, outcome pipeline and family. */

export type CampaignFamily = "backlink" | "general";

export interface CampaignType {
  id: string;
  label: string;
  family: CampaignFamily;
  description: string;
  /** Outcome pipeline stages, in order. */
  pipeline: string[];
  /** Extra per-lead fields the type uses (stored in campaign_leads.custom JSON). */
  leadFields: Array<{ key: string; label: string; kind: "text" | "url" | "textarea" }>;
  /** Backlink types default to one email per domain per day. */
  perDomainCap: boolean;
}

export const CAMPAIGN_TYPES: CampaignType[] = [
  {
    id: "broken-link",
    label: "Broken-link replacement",
    family: "backlink",
    description: "A page links to a dead resource; offer your working page as the replacement.",
    pipeline: ["prospect", "pitched", "in-conversation", "agreed", "published", "link-live", "lost"],
    leadFields: [
      { key: "targetPage", label: "Target page URL", kind: "url" },
      { key: "brokenUrl", label: "Dead link URL", kind: "url" },
      { key: "brokenLabel", label: "What the dead link pointed to", kind: "text" },
    ],
    perDomainCap: true,
  },
  {
    id: "resource-page",
    label: "Resource-page inclusion",
    family: "backlink",
    description: "Ask a curated resource/list page to add your page alongside similar entries.",
    pipeline: ["prospect", "pitched", "in-conversation", "agreed", "published", "link-live", "lost"],
    leadFields: [
      { key: "targetPage", label: "Resource page URL", kind: "url" },
      { key: "existingEntries", label: "Two entries already on their page", kind: "text" },
    ],
    perDomainCap: true,
  },
  {
    id: "guest-post",
    label: "Guest-post pitch",
    family: "backlink",
    description: "Pitch a concrete article idea to a blog editor, with a real compliment about their content.",
    pipeline: ["prospect", "pitched", "in-conversation", "agreed", "writing", "published", "link-live", "lost"],
    leadFields: [
      { key: "targetPage", label: "Their blog / post you read", kind: "url" },
      { key: "pitchIdea", label: "Proposed guest post title", kind: "text" },
      { key: "compliment", label: "One true sentence about their post", kind: "textarea" },
    ],
    perDomainCap: true,
  },
  {
    id: "link-insertion",
    label: "Link insertion / niche edit",
    family: "backlink",
    description: "An existing article would genuinely be improved by linking to your page in context.",
    pipeline: ["prospect", "pitched", "in-conversation", "agreed", "published", "link-live", "lost"],
    leadFields: [
      { key: "targetPage", label: "Article URL", kind: "url" },
      { key: "anchor", label: "Suggested anchor text", kind: "text" },
      { key: "contextLine", label: "The sentence/paragraph it fits", kind: "textarea" },
    ],
    perDomainCap: true,
  },
  {
    id: "digital-pr",
    label: "Digital PR / expert quote",
    family: "backlink",
    description: "Answer journalist/expert-quote requests (HARO-style) with checkable claims from your research.",
    pipeline: ["prospect", "pitched", "in-conversation", "quoted", "published", "link-live", "lost"],
    leadFields: [
      { key: "queryTopic", label: "The request topic", kind: "text" },
      { key: "claim1", label: "First checkable claim", kind: "textarea" },
      { key: "claim2", label: "Second claim or example", kind: "textarea" },
    ],
    perDomainCap: false,
  },
  {
    id: "podcast",
    label: "Podcast / community pitch",
    family: "backlink",
    description: "Pitch yourself or your story as a guest for a show or community.",
    pipeline: ["prospect", "pitched", "in-conversation", "booked", "recorded", "published", "link-live", "lost"],
    leadFields: [
      { key: "showName", label: "Show / community name", kind: "text" },
      { key: "episodeRef", label: "An episode you actually heard", kind: "text" },
      { key: "topics", label: "Topics you can speak to", kind: "textarea" },
    ],
    perDomainCap: false,
  },
  {
    id: "directory",
    label: "Directory follow-up",
    family: "backlink",
    description: "Correct an out-of-date listing, or ask a directory to add you to the right category.",
    pipeline: ["prospect", "pitched", "in-conversation", "updated", "link-live", "lost"],
    leadFields: [
      { key: "targetPage", label: "Listing page URL", kind: "url" },
      { key: "wrongDetail", label: "The detail that is out of date", kind: "text" },
      { key: "correctDetail", label: "The correct detail", kind: "text" },
    ],
    perDomainCap: true,
  },
  {
    id: "client-outreach",
    label: "Client outreach",
    family: "general",
    description: "Offer your service to businesses that could use it, with a specific personalised opener.",
    pipeline: ["prospect", "contacted", "replied", "call-booked", "proposal", "won", "lost"],
    leadFields: [
      { key: "business", label: "Business name", kind: "text" },
      { key: "personalLine", label: "Personalised opening line", kind: "textarea" },
      { key: "service", label: "Service offered", kind: "text" },
    ],
    perDomainCap: false,
  },
  {
    id: "partnership",
    label: "Partnership",
    family: "general",
    description: "Propose a collaboration: cross-promotion, integration, co-marketing, affiliate.",
    pipeline: ["prospect", "contacted", "replied", "in-talks", "agreed", "live", "closed"],
    leadFields: [
      { key: "proposal", label: "The collaboration idea", kind: "textarea" },
    ],
    perDomainCap: false,
  },
  {
    id: "sales",
    label: "Sales outreach",
    family: "general",
    description: "Product-led cold outreach to prospective customers.",
    pipeline: ["prospect", "contacted", "replied", "meeting", "opportunity", "won", "lost"],
    leadFields: [
      { key: "company", label: "Company", kind: "text" },
      { key: "painPoint", label: "Their likely pain point", kind: "textarea" },
    ],
    perDomainCap: false,
  },
  {
    id: "recruiting",
    label: "Recruiting outreach",
    family: "general",
    description: "Reach out to candidates about a role.",
    pipeline: ["prospect", "contacted", "replied", "screening", "interview", "offer", "closed"],
    leadFields: [
      { key: "role", label: "Role", kind: "text" },
      { key: "fitNote", label: "Why they fit", kind: "textarea" },
    ],
    perDomainCap: false,
  },
  {
    id: "custom",
    label: "Custom campaign",
    family: "general",
    description: "Blank campaign — your own fields, pipeline and templates.",
    pipeline: ["prospect", "contacted", "replied", "engaged", "won", "lost"],
    leadFields: [],
    perDomainCap: false,
  },
];

export function getCampaignType(id: string): CampaignType {
  return CAMPAIGN_TYPES.find((t) => t.id === id) ?? CAMPAIGN_TYPES[CAMPAIGN_TYPES.length - 1];
}

export const BACKLINK_TYPES = CAMPAIGN_TYPES.filter((t) => t.family === "backlink").map((t) => t.id);
