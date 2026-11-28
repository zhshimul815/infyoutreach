import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { base64UrlEncode, randomToken, sha256Hex } from "@/lib/crypto";
import { googleAuthUrl } from "@/lib/providers/gmail";
import { microsoftAuthUrl } from "@/lib/providers/outlook";

/**
 * OAuth app credentials come from Worker secrets / env:
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *   MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET (optional MICROSOFT_TENANT_ID)
 */
export async function oauthAppCredentials(kind: string): Promise<{ clientId: string; clientSecret: string; tenantId?: string }> {
  let env: Record<string, string | undefined> = { ...process.env };
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const ctx = await getCloudflareContext({ async: true });
    env = { ...env, ...(ctx?.env as Record<string, string | undefined>) };
  } catch {
    /* local node runtime */
  }
  if (kind === "gmail") {
    return { clientId: env.GOOGLE_CLIENT_ID ?? "", clientSecret: env.GOOGLE_CLIENT_SECRET ?? "" };
  }
  return {
    clientId: env.MICROSOFT_CLIENT_ID ?? "",
    clientSecret: env.MICROSOFT_CLIENT_SECRET ?? "",
    tenantId: env.MICROSOFT_TENANT_ID ?? "common",
  };
}

export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const db = await getDb();
  const user = await getCurrentUser(db);
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  const { clientId, tenantId } = await oauthAppCredentials(kind);
  if (!clientId) {
    return NextResponse.json(
      {
        error: `OAuth is not configured: set ${kind === "gmail" ? "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET" : "MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET"} as Worker secrets (see docs/providers/${kind === "gmail" ? "gmail" : "outlook"}.md).`,
      },
      { status: 400 },
    );
  }
  const state = randomToken(16);
  const verifier = randomToken(32);
  const challenge = base64UrlEncode(new Uint8Array(Buffer.from(await sha256Hex(verifier), "hex")));
  const store = await cookies();
  const cookieOpts = { httpOnly: true, sameSite: "lax" as const, maxAge: 600, path: "/" };
  store.set("oauth_state", state, cookieOpts);
  store.set("oauth_verifier", verifier, cookieOpts);
  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/api/oauth/${kind}/callback`;
  const url =
    kind === "gmail"
      ? googleAuthUrl({ clientId, redirectUri, state, codeChallenge: challenge })
      : microsoftAuthUrl({ clientId, redirectUri, state, codeChallenge: challenge, tenantId });
  return NextResponse.redirect(url);
}
