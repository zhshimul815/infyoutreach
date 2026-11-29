# Playbooks

One playbook per campaign type. Every playbook follows the same infyOutreach flow: create the campaign → import prospects → verify emails → draft from the template pack → work the Review Queue one by one → send with caps/jitter → sequences pause on reply → handle replies in the unified inbox → track the outcome to its pipeline end.

## Broken-link (`broken-link`)

- **Goal:** A page links to a dead URL; you offer your live page as the replacement.
- **Key fields:** `target_page, broken_url, replacement_page, anchor_text`
- **Sequence timing:** Day 0 pitch → Day 4 bump → Day 9 final, then stop.
- **Tips:** Verify the link is actually broken (fetch it) and that your replacement genuinely covers the same topic. One screenshot or the exact dead URL in the first line earns replies.

## Resource-page (`resource-page`)

- **Goal:** Your page belongs on a curated resource/list page.
- **Key fields:** `target_page, resource_page_url, suggested_section`
- **Sequence timing:** Day 0 → Day 5 → Day 11.
- **Tips:** Name the exact section your link fits and why it helps that page's readers. Suggest the anchor text to make saying yes effortless.

## Guest-post (`guest-post`)

- **Goal:** Pitch article ideas to a publication.
- **Key fields:** `publication, pitch_idea (×3), author_bio, sample_links`
- **Sequence timing:** Day 0 → Day 6 → Day 12.
- **Tips:** Lead with 2–3 specific headlines matched to their recent posts, not 'I write about marketing'. Include one sample link, not five.

## Link-insertion (`link-insertion`)

- **Goal:** An existing article should mention/link your resource.
- **Key fields:** `article_url, insertion_point, replacement_or_new, anchor_text`
- **Sequence timing:** Day 0 → Day 4 → Day 10.
- **Tips:** Quote the exact sentence your link improves. Offer the edited sentence ready to paste.

## Digital-PR (`digital-PR`)

- **Goal:** Pitch a story, data or expert comment to journalists/creators.
- **Key fields:** `outlet, story_angle, asset_url, deadline`
- **Sequence timing:** Day 0 → Day 3 → Day 7 (short — news decays).
- **Tips:** Put the story in the subject line. Attach nothing; link the asset. Respect the deadline or do not pitch.

## Podcast (`podcast`)

- **Goal:** Pitch a guest (often yourself or a client) to a podcast.
- **Key fields:** `show_name, episode_reference, topic_ideas, guest_bio, audience_fit`
- **Sequence timing:** Day 0 → Day 6 → Day 13.
- **Tips:** Reference a specific recent episode and extend its topic. Offer 3 concrete episode ideas and a one-line bio.

## Directory (`directory`)

- **Goal:** Submit/list a product or site in a directory.
- **Key fields:** `directory_url, listing_category, submission_requirements`
- **Sequence timing:** Day 0 → Day 7 single follow-up.
- **Tips:** Many directories are form-only — track those as tasks, not emails. For email submissions, include every field they ask for in the first message.

## Client-outreach (`client-outreach`)

- **Goal:** Win clients for your service.
- **Key fields:** `prospect_company, pain_point, relevant_result, call_link`
- **Sequence timing:** Day 0 → Day 3 → Day 7 → Day 12 break-up.
- **Tips:** One specific observation about *their* business per email. Outcome pipeline: replied → call booked → proposal → won/lost.

## Partnership (`partnership`)

- **Goal:** Propose a collaboration, co-marketing or integration.
- **Key fields:** `partner, proposed_collaboration, mutual_benefit, audience_size`
- **Sequence timing:** Day 0 → Day 5 → Day 11.
- **Tips:** State what their audience gets, concretely, before what you get. Small first step beats a grand proposal.

## Sales (`sales`)

- **Goal:** Direct product/service outreach to prospects.
- **Key fields:** `company, use_case, trigger_event, proof_point`
- **Sequence timing:** Day 0 → Day 2 → Day 5 → Day 9 break-up.
- **Tips:** Use a real trigger (hiring, launch, funding, tech change). Short emails: 50–100 words. See the provider terms warning — mailbox providers only for cold sales mail.

## Recruiting (`recruiting`)

- **Goal:** Reach candidates or hiring partners.
- **Key fields:** `role, candidate_background, opportunity_highlight, apply_link`
- **Sequence timing:** Day 0 → Day 4 → Day 9.
- **Tips:** Name why this person fits this role specifically. Be transparent that it is a recruiting email and make opting out one click.

## Custom (`custom`)

- **Goal:** Anything that does not fit the other eleven.
- **Key fields:** `You define the fields.`
- **Sequence timing:** You define the timing.
- **Tips:** Start from the closest built-in type and clone it — you inherit sensible fields and a template pack, then adjust.

## General rules that apply to every playbook

- Verify the facts in the pitch (the broken link, the episode, the article) on the day you send, not the day you imported the list.
- One recipient domain per day by default for backlink campaign types.
- A reply — any reply — pauses the sequence. Never let a follow-up cross a human conversation.
- Record the outcome honestly, including 'no'. Clean outcome data is what makes the next campaign better.
