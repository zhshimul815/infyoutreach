import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME } from "@/lib/config";
import { getDb, nowIso, q1, run, uid } from "@/lib/db";
import { hashPassword } from "@/lib/crypto";
import { setSessionCookie, startSession } from "@/lib/auth";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const invite = await q1<{ id: string; email: string; role: string; accepted_at: string | null; expires_at: string }>(
    db,
    "SELECT * FROM team_invites WHERE token = ?",
    token,
  );
  const valid = invite && !invite.accepted_at && new Date(invite.expires_at).getTime() > Date.now();

  async function accept(formData: FormData) {
    "use server";
    const db2 = await getDb();
    const inv = await q1<{ id: string; email: string; role: string; accepted_at: string | null; expires_at: string }>(
      db2,
      "SELECT * FROM team_invites WHERE token = ?",
      token,
    );
    if (!inv || inv.accepted_at || new Date(inv.expires_at).getTime() <= Date.now()) redirect("/login");
    const name = String(formData.get("name") ?? "");
    const password = String(formData.get("password") ?? "");
    if (password.length < 10) throw new Error("Password must be at least 10 characters.");
    const userId = uid("usr");
    await run(
      db2,
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      userId,
      inv!.email,
      name,
      await hashPassword(password),
      inv!.role,
      nowIso(),
    );
    await run(db2, "UPDATE team_invites SET accepted_at = ? WHERE id = ?", nowIso(), inv!.id);
    const sessionToken = await startSession(db2, userId);
    await setSessionCookie(sessionToken);
    redirect("/app");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle>Join {APP_NAME}</CardTitle>
        </CardHeader>
        <CardContent>
          {!valid ? (
            <p className="text-sm text-muted-foreground">
              This invite link is invalid or has expired. Ask the instance owner for a fresh one.
            </p>
          ) : (
            <form action={accept} className="space-y-4">
              <p className="text-sm text-muted-foreground">
                You were invited as <strong>{invite.role}</strong> with the email <strong>{invite.email}</strong>. Set
                your name and a password to join.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="name">Your name</Label>
                <Input id="name" name="name" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password (10+ characters)</Label>
                <Input id="password" name="password" type="password" required />
              </div>
              <Button type="submit" className="w-full">Join the team</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
