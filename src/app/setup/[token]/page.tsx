import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME } from "@/lib/config";
import { getDb, setSetting } from "@/lib/db";
import { createUser, startSession, setSessionCookie, userCount } from "@/lib/auth";
import { timingSafeEqual } from "@/lib/crypto";
import { TEMPLATE_PACK } from "@/lib/template-packs";
import { nowIso, run, uid } from "@/lib/db";

/**
 * First-run setup, gated by the SETUP_TOKEN secret (MailSuite precedent).
 * Visit /setup/<token> once; after the owner exists this page is gone.
 * Without a SETUP_TOKEN configured, /setup works only while zero users exist
 * on a local instance (documented behaviour for local dev).
 */
async function setupAction(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const expected = process.env.SETUP_TOKEN ?? "";
  if (expected && !timingSafeEqual(token, expected)) redirect("/setup?error=token");
  const db = await getDb();
  if ((await userCount(db)) > 0) redirect("/login");
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!name || !email || password.length < 10) redirect(`/setup/${token}?error=fields`);
  const userId = await createUser(db, email, name, password, "owner");
  await setSetting(db, "instance_name", String(formData.get("instance") ?? "") || APP_NAME);
  // Seed the built-in template library on first run.
  for (const t of TEMPLATE_PACK) {
    await run(
      db,
      "INSERT INTO templates (id, name, campaign_type, subject, body, personalise_note, is_builtin, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)",
      uid("tpl"),
      t.name,
      t.campaignType,
      t.subject,
      t.body,
      t.personaliseNote,
      nowIso(),
    );
  }
  const session = await startSession(db, userId);
  await setSessionCookie(session);
  redirect("/app/mailboxes?welcome=1");
}

export default async function SetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const db = await getDb();
  if ((await userCount(db)) > 0) redirect("/login");
  const expected = process.env.SETUP_TOKEN ?? "";
  const tokenOk = !expected || timingSafeEqual(token, expected);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-5">
      <Card className="w-full">
        <CardHeader className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="mx-auto mb-2 size-12" />
          <CardTitle className="text-xl">Set up {APP_NAME}</CardTitle>
          <CardDescription>Create the owner account for this instance. This page disappears afterwards.</CardDescription>
        </CardHeader>
        <CardContent>
          {!tokenOk ? (
            <p className="text-sm text-destructive">
              This setup link is not valid. Open the exact link from your deployment notes (it contains your SETUP_TOKEN).
            </p>
          ) : (
            <form action={setupAction} className="space-y-4">
              <input type="hidden" name="token" value={token} />
              <div className="space-y-2">
                <Label htmlFor="instance">Instance name</Label>
                <Input id="instance" name="instance" placeholder={APP_NAME} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="name">Your name</Label>
                <Input id="name" name="name" required autoComplete="name" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" required autoComplete="email" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password (10+ characters)</Label>
                <Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" />
              </div>
              {error === "fields" && <p className="text-sm text-destructive">Fill in every field; the password needs 10+ characters.</p>}
              <Button type="submit" className="w-full">Create owner account</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
