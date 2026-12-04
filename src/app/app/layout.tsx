import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { APP_NAME } from "@/lib/config";
import { getDb, q1 } from "@/lib/db";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  LayoutDashboard, FolderKanban, Users, Megaphone, ListChecks, Inbox, Link2,
  LayoutTemplate, Mailbox, BarChart3, Settings, LogOut, Bell, Sparkles, Search, HeartPulse, Building2,
} from "lucide-react";

const NAV = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/app/contacts", label: "Contacts", icon: Users },
  { href: "/app/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/app/review", label: "Review Queue", icon: ListChecks },
  { href: "/app/inbox", label: "Inbox", icon: Inbox },
  { href: "/app/links", label: "Links", icon: Link2 },
  { href: "/app/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/app/mailboxes", label: "Mailboxes", icon: Mailbox },
  { href: "/app/reports", label: "Reports", icon: BarChart3 },
  { href: "/app/assistant", label: "Assistant", icon: Sparkles },
  { href: "/app/lead-finder", label: "Lead Finder", icon: Search },
  { href: "/app/deliverability", label: "Deliverability", icon: HeartPulse },
  { href: "/app/agency", label: "Agency", icon: Building2 },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

async function signOutAction() {
  "use server";
  const db = await getDb();
  await clearSessionCookie(db);
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const db = await getDb();
  const user = await getCurrentUser(db);
  if (!user) redirect("/login");
  const unread = await q1<{ n: number }>(db, "SELECT COUNT(*) AS n FROM notifications WHERE read = 0");
  const pendingReview = await q1<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM campaign_leads WHERE status = 'pending-review'",
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-sidebar p-4 md:flex">
        <Link href="/app" className="mb-6 flex items-center gap-2 px-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="size-8" />
          <span className="font-semibold tracking-tight">{APP_NAME}</span>
        </Link>
        <nav className="flex-1 space-y-1 overflow-y-auto">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <item.icon className="size-4 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.href === "/app/review" && (pendingReview?.n ?? 0) > 0 && (
                <Badge variant="secondary">{pendingReview?.n}</Badge>
              )}
              {item.href === "/app/inbox" && (unread?.n ?? 0) > 0 && <Badge variant="secondary">{unread?.n}</Badge>}
            </Link>
          ))}
        </nav>
        <div className="border-t pt-3">
          <p className="px-2 text-sm font-medium">{user.name || user.email}</p>
          <p className="px-2 text-xs text-muted-foreground">{user.email} · {user.role}</p>
          <form action={signOutAction} className="mt-2">
            <Button type="submit" variant="ghost" size="sm" className="w-full justify-start">
              <LogOut className="mr-2 size-4" /> Sign out
            </Button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/90 px-4 py-2.5 backdrop-blur md:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="size-7" />
          <span className="font-semibold">{APP_NAME}</span>
          <span className="flex-1" />
          {(unread?.n ?? 0) > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Bell className="size-4" /> {unread?.n}
            </span>
          )}
          <ThemeToggle />
        </header>
        <nav className="flex gap-1 overflow-x-auto border-b px-3 py-2 md:hidden">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm hover:bg-muted">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="hidden justify-end px-6 pt-3 md:flex">
          <ThemeToggle />
        </div>
        <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-2 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
