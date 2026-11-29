/**
 * Built-in template packs (plan §8.1). Generalised from the owner's proven
 * meetBlogging outreach templates: plain, honest, specific — no hype, no
 * invented numbers. Voice rule for every pack: personalise with a real
 * detail, or do not send.
 */

export interface TemplatePackItem {
  campaignType: string;
  name: string;
  subject: string;
  altSubject?: string;
  body: string;
  personaliseNote: string;
  isFollowUp?: boolean;
}

const SIGNOFF = `{{senderName|Best regards}}
{{project.name}}`;

export const TEMPLATE_PACK: TemplatePackItem[] = [
  {
    campaignType: "guest-post",
    name: "Guest-post pitch",
    subject: "Guest post idea for {{custom.blogName|your blog}}: {{custom.pitchIdea}}",
    altSubject: "I can write the piece your readers keep asking about",
    body: `Hi {{firstName|there}},

I read your post {{custom.targetTitle|on your blog}} — {{custom.compliment|it covered the topic clearly}}.

I'd like to write a guest post for you: "{{custom.pitchIdea}}." It would cover the practical side of the topic with a worked example readers can copy, written to your usual length and format, and not published anywhere else.

Happy to send an outline first if that's easier.

${SIGNOFF}`,
    personaliseNote: "The compliment must name a real post and a real detail from it. The proposed title should fill a gap their site visibly has.",
  },
  {
    campaignType: "resource-page",
    name: "Resource-page inclusion",
    subject: "A resource for your {{custom.pageTopic|resources}} page",
    altSubject: "Suggestion for your resource page",
    body: `Hi {{firstName|there}},

Your resource page is one of the lists I send people to when they ask about this topic. One entry that would fit: {{yourPageTitle}} — {{custom.assetSummary|a practical, up-to-date guide on the topic}}.

It sits alongside your entries on {{custom.existingEntries|similar tools}}, and it covers an angle your page doesn't have yet.

Link, if it's useful: {{yourPage}}

No worries at all if it's not a fit.

${SIGNOFF}`,
    personaliseNote: "Name two entries already on their page so it's clear you read it. Only pitch pages that genuinely match the list's topic.",
  },
  {
    campaignType: "broken-link",
    name: "Broken-link replacement",
    subject: "Dead link on your {{custom.pageTopic|page}}",
    altSubject: "One link on your page returns a 404",
    body: `Hi {{firstName|there}},

Small thing: on your page {{targetPage}}, the link to {{custom.brokenLabel|a resource you recommend}} is dead — it returns an error as of today ({{brokenUrl}}).

If you want a working replacement, my page {{yourPageTitle}} covers the same ground: {{custom.assetSummary|the same topic, kept up to date}}. It's here: {{yourPage}}

If you'd rather just remove the dead link, that helps your readers too. Either way, thought you'd want to know.

${SIGNOFF}`,
    personaliseNote: "Verify the link is actually dead the same day you send, and note the exact error. Your replacement must cover the same topic as the dead page.",
  },
  {
    campaignType: "directory",
    name: "Directory / listing follow-up",
    subject: "Correction for a listing on your directory",
    altSubject: "One detail in a listing is out of date",
    body: `Hi {{firstName|there}},

Thanks for the listing on your directory. One detail on it is now out of date: it says {{custom.wrongDetail}}, but {{custom.correctDetail}}.

The current facts are on our page here: {{yourPage}}

If additions are possible instead: we fit your {{custom.category|relevant}} section because of one specific reason — happy to send submission details whenever you need them.

Thanks for running the directory — it's one of the cleaner ones in this space.

${SIGNOFF}`,
    personaliseNote: "Quote the exact wrong detail from the live listing, word for word. One correction per email.",
  },
  {
    campaignType: "digital-pr",
    name: "Expert-quote pitch (HARO-style)",
    subject: "Source for your request: {{custom.queryTopic}}",
    altSubject: "A quotable source on {{custom.queryTopic}}",
    body: `Hi {{firstName|there}},

Re your request on {{custom.queryTopic}}: at {{project.name}} we track this area closely. Two points your piece can use, with the data behind them:

1. {{custom.claim1}}
2. {{custom.claim2}}

Happy to answer follow-ups or provide the underlying numbers today.

${SIGNOFF}`,
    personaliseNote: "Answer the journalist's actual question in the first two lines. Both claims must come from your published research with a page you can link.",
  },
  {
    campaignType: "podcast",
    name: "Podcast / community pitch",
    subject: "Guest idea for {{custom.showName|your show}}",
    altSubject: "A founder story for {{custom.showName}} — no pitch, just the build",
    body: `Hi {{firstName|there}},

I listen to {{custom.showName}} — the episode with {{custom.episodeRef|a recent guest}} stuck with me because it was specific about what actually worked.

I build {{project.name}} and write up what works — including the failures. Topics I can speak to concretely: {{custom.topics}}.

No product pitch — the story and the numbers are the interesting part.

${SIGNOFF}`,
    personaliseNote: "Name a real episode and one true, specific reason it stuck with you.",
  },
  {
    campaignType: "link-insertion",
    name: "Link insertion request",
    subject: "A link that would strengthen your article",
    altSubject: "One addition for your article on this topic",
    body: `Hi {{firstName|there}},

I was reading your article ({{targetPage}}) and the section around "{{custom.contextLine|one of the key points}}" is exactly where readers tend to want a deeper resource.

My page {{yourPageTitle}} covers that specific point in depth: {{yourPage}}

If you think it helps your readers, a link there with anchor "{{anchor|the natural wording}}" would fit the sentence as written. No worries if your policy is not to edit published pieces.

${SIGNOFF}`,
    personaliseNote: "Quote the real sentence from their article. If the link doesn't genuinely improve that paragraph, don't send.",
  },
  {
    campaignType: "client-outreach",
    name: "Client outreach — service offer",
    subject: "A quick idea for {{custom.business|your business}}",
    altSubject: "Noticed something specific about {{custom.business|your site}}",
    body: `Hi {{firstName|there}},

{{custom.personalLine}}

I help businesses like yours with {{custom.service}}. One concrete thing I'd do first: {{custom.firstStep|a specific, checkable improvement}}.

Worth a short call this week to see if it's a fit? If not, no follow-up spam — just this and one bump.

${SIGNOFF}`,
    personaliseNote: "The personalised line must reference something real and specific about their business. Generic openers get deleted.",
  },
  {
    campaignType: "partnership",
    name: "Partnership proposal",
    subject: "A collaboration idea for {{project.name}} × you",
    body: `Hi {{firstName|there}},

I use and recommend your work, and I think there's a clean collaboration between us: {{custom.proposal}}

It costs neither of us anything to test, and both audiences get something useful. Happy to draft the first version myself so you can judge the quality before committing to anything.

${SIGNOFF}`,
    personaliseNote: "Be specific about what each side does and gets. Vague 'let's collaborate' emails go nowhere.",
  },
  {
    campaignType: "sales",
    name: "Sales outreach — pain point",
    subject: "How {{custom.company|your team}} handles {{custom.painPoint|this}}",
    body: `Hi {{firstName|there}},

Most teams I speak to handle {{custom.painPoint|this workflow}} manually and lose hours a week to it. {{project.name}} was built to remove exactly that work.

If it's relevant, I can show you a 10-minute walkthrough using an example close to your setup. If it's not a problem for you, tell me and I'll close the loop.

${SIGNOFF}`,
    personaliseNote: "Name a real pain point for their role/company size. Offer an easy, honest way to say no.",
  },
  {
    campaignType: "recruiting",
    name: "Recruiting outreach",
    subject: "A {{custom.role|role}} that matches your work",
    body: `Hi {{firstName|there}},

Your background stood out for one specific reason: {{custom.fitNote}}.

We're hiring a {{custom.role}} at {{project.name}}. The role, the salary range and the working setup are all written up here: {{yourPage}}

If the timing is wrong, no pressure — happy to stay in touch for later roles.

${SIGNOFF}`,
    personaliseNote: "The fit note must reference their actual work. Include the salary range in the linked write-up — candidates ignore roles without one.",
  },
  {
    campaignType: "custom",
    name: "Follow-up bump (any campaign)",
    subject: "Re: {{custom.originalSubject|my last note}}",
    body: `Hi {{firstName|there}},

Floating my last note to the top of your inbox — I know outreach email is easy to miss.

The short version: {{custom.shortVersion|one line on what you offered and why it fits them}}.

Either way is fine — a yes, a no, or a "not now" all help me close the loop.

${SIGNOFF}`,
    personaliseNote: "One bump, short, no guilt-tripping. Restate the offer in a single line.",
    isFollowUp: true,
  },
  {
    campaignType: "custom",
    name: "Thank-you note (after a link or yes)",
    subject: "Thank you",
    body: `Hi {{firstName|there}},

Just a thank-you — I saw the update go live and I appreciate you taking the time.

If I can return the favour — a quote, data from our research, or a share to our audience — say the word.

${SIGNOFF}`,
    personaliseNote: "Send it the day you see the link live. Offer something real in return.",
    isFollowUp: true,
  },
];
