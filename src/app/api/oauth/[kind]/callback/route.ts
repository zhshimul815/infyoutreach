import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb, nowIso, run, uid } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { getRuntimeEnv } from "@/lib/providers/index";
import { exchangeGoogleCode } from "@/lib/providers/gmail";
import { oauthAppCredentials } from "../start/route";

export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const store = await cookies();
  const expected = store.get("oauth_state")?.value ?? "";
  const verifier = store.get("oauth_verifier")?.value ?? "";
  const db = await getDb();
  const user = await getCurrentUser(db);
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  if (!code || !expected || state !== expected || !verifier) {
    return NextResponse.redirect(new URL("/app/mailboxes?error=oauth-state", request.url));
  }
  const creds = await oauthAppCredentials(kind);
  const env = await getRuntimeEnv();
  const redirectUri = `${url.origin}/api/oauth/${kind}/callback`;
  try {
    let refreshToken = "";
    let email = "";
    if (kind === "gmail") {
      const result = await exchangeGoogleCode(
        { credentials: { clientId: creds.clientId, clientSecret: creds.clientSecret }, redirectUri, codeVerifier: verifier },
        code,
      );
      refreshToken = result.refreshToken;
      email = result.email;
    } else {
      // Microsoft identity platform token exchange (authorization_code + PKCE).
      const tenant = creds.tenantId || "common";
      const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          scope: "openid profile email offline_access Mail.Read Mail.Send User.Read",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string };
      if (!data.refresh_token || !data.access_token) throw new Error("Microsoft did not return a refresh token.");
      refreshToken = data.refresh_token;
      const me = await fetch("https://graph.microsoft.com/v1.0/me", {
        headers: { authorization: `Bearer ${data.access_token}` },
      });
      const profile = (await me.json().catch(() => ({}))) as { mail?: string; userPrincipalName?: string };
      email = profile.mail ?? profile.userPrincipalName ?? "";
    }
    if (!email) throw new Error("Could not read the account email address.");
    const mailboxKind = kind === "gmail" ? "gmail" : "outlook";
    await run(
      db,
      `INSERT INTO mailboxes (id, kind, label, email, credentials_enc, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?)`,
      uid("mbx"),
      mailboxKind,
      `${mailboxKind === "gmail" ? "Gmail" : "Outlook"} — ${email}`,
      email,
      await encryptSecret(
        env.APP_SECRET ?? "",
        JSON.stringify({ clientId: creds.clientId, clientSecret: creds.clientSecret, refreshToken, tenantId: creds.tenantId ?? "" }),
      ),
      nowIso(),
    );
    return NextResponse.redirect(new URL("/app/mailboxes", request.url));
  } catch {
    return NextResponse.redirect(new URL("/app/mailboxes?error=oauth-failed", request.url));
  }
}
