import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME } from "@/lib/config";
import { getDb } from "@/lib/db";
import { authenticate, getCurrentUser, startSession, setSessionCookie, userCount } from "@/lib/auth";
import { verifyTotp } from "@/lib/crypto";
import { q1 } from "@/lib/db";

async function loginAction(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const totp = String(formData.get("totp") ?? "");
  const db = await getDb();
  const user = await authenticate(db, email, password);
  if (!user) redirect("/login?error=invalid");
  if (user.totpEnabled) {
    const row = await q1<{ totp_secret: string }>(db, "SELECT totp_secret FROM users WHERE id = ?", user.id);
    if (!row?.totp_secret || !(await verifyTotp(row.totp_secret, totp))) redirect("/login?error=totp");
  }
  const token = await startSession(db, user.id);
  await setSessionCookie(token);
  redirect("/app");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await getCurrentUser().catch(() => null);
  if (user) redirect("/app");
  const db = await getDb();
  const count = await userCount(db);
  if (count === 0) redirect("/setup");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-5">
      <Card className="w-full">
        <CardHeader className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="mx-auto mb-2 size-12" />
          <CardTitle className="text-xl">Sign in to {APP_NAME}</CardTitle>
          <CardDescription>This is your own self-hosted instance.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={loginAction} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" name="password" type="password" required autoComplete="current-password" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="totp">Two-factor code (if enabled)</Label>
              <Input id="totp" name="totp" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" />
            </div>
            {error === "invalid" && <p className="text-sm text-destructive">Email or password did not match.</p>}
            {error === "totp" && <p className="text-sm text-destructive">That two-factor code was not right.</p>}
            <Button type="submit" className="w-full">Sign in</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
