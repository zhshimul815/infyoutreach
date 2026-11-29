import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";
import {
  MailCheck, ListChecks, ShieldCheck, Link2, Inbox, BarChart3, Cloud, KeyRound, ArrowRight,
} from "lucide-react";

const features = [
  {
    icon: ListChecks,
    title: "Review-first campaigns",
    body: "Templates draft every email; you approve, edit or skip one by one in the Review Queue, then send selected, one-by-one or all. No blast-and-pray.",
  },
  {
    icon: Link2,
    title: "Backlink outreach built in",
    body: "Broken-link, resource-page, guest-post and PR campaign types with the full pipeline: pitched, agreed, published, link verified live, then monitored forever.",
  },
  {
    icon: Inbox,
    title: "Unified inbox",
    body: "Replies from every mailbox in one place, auto-classified (interested, not interested, out-of-office, referral). Sequences pause the moment someone replies.",
  },
  {
    icon: ShieldCheck,
    title: "Deliverability discipline",
    body: "Per-mailbox caps, sending windows, jitter, ramp-up mode, SPF/DKIM/DMARC checks and spam scoring — the honest alternative to a warmup network.",
  },
  {
    icon: MailCheck,
    title: "Delivery report & dead leads",
    body: "Every bounce with its reason, and the dead-lead workflow: fix the address and re-queue, swap the contact, or drop the lead with a reason.",
  },
  {
    icon: BarChart3,
    title: "Client-ready reports",
    body: "White-label PDF and CSV reports with shareable links — built for freelancers and small agencies running outreach for clients.",
  },
];

const providers = ["Gmail", "Outlook", "Custom SMTP/IMAP", "Resend", "Amazon SES", "Brevo", "MailerSend", "Cloudflare Email"];

export default async function HomePage() {
  const user = await getCurrentUser().catch(() => null);
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-20">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="size-9" />
          <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
          <Badge variant="secondary">open source · MIT</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" render={<Link href="/login" />}>Sign in</Button>
          <Button render={<Link href={user ? "/app" : "/login"} />}>
            Open the app <ArrowRight className="ml-1 size-4" />
          </Button>
        </div>
      </header>

      <section className="py-14 text-center sm:py-20">
        <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
          Cold outreach you own, with backlink outreach built in
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
          {APP_NAME} is a free, self-hosted alternative to Pitchbox, BuzzStream, Instantly and Smartlead. {APP_TAGLINE}
          Your leads, your mailboxes, your data — running on your own Cloudflare account for $0.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          {providers.map((p) => (
            <Badge key={p} variant="outline">{p}</Badge>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Send from your own accounts and keys. No telemetry, no phone-home, ever.</p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <Card key={f.title}>
            <CardHeader>
              <f.icon className="mb-2 size-6 text-primary" />
              <CardTitle className="text-base">{f.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{f.body}</CardContent>
          </Card>
        ))}
      </section>

      <section className="mt-14 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <Cloud className="mb-2 size-6 text-primary" />
            <CardTitle className="text-base">One-click Cloudflare deploy</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            No server to babysit, no Docker, no always-on process. Deploy to Cloudflare Workers with D1, Queues, Cron and R2 —
            a solo user sending 50 emails a day stays comfortably inside the free tier.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <KeyRound className="mb-2 size-6 text-primary" />
            <CardTitle className="text-base">Honest limits</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            A self-hosted instance has no pooled warmup network and no bought lead database — we say so, and ship ramp-up
            schedules, DNS checks and import-first prospecting instead. API email providers (Resend, SES, Brevo, MailerSend)
            prohibit unsolicited cold outreach in their terms; {APP_NAME} warns you in the UI and recommends mailbox sending for outreach.
          </CardContent>
        </Card>
      </section>

      <footer className="mt-16 border-t pt-6 text-center text-sm text-muted-foreground">
        {APP_NAME} · MIT licensed · Self-hosted — your instance, your data.
      </footer>
    </main>
  );
}
