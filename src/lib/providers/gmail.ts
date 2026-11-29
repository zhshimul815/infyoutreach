import type { AdapterContext, InboundEvent, OutboundMessage, SenderAdapter } from "./types";
import { base64UrlEncodeString, mimeMessage } from "./types";

/**
 * Gmail adapter — Gmail API with OAuth2.
 * Mailbox credentials: { clientId, clientSecret, refreshToken }.
 * The access token is fetched per send (refresh tokens are long-lived);
 * for high volume the caller may cache it in the poll cursor store.
 */

export async function googleAccessToken(ctx: AdapterContext): Promise<string> {
  const f = ctx.fetchFn ?? fetch;
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: ctx.credentials.clientId,
      client_secret: ctx.credentials.clientSecret,
      refresh_token: ctx.credentials.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(`Google OAuth failed (${res.status}): ${data.error_description ?? "token refresh rejected — reconnect the mailbox"}`);
  }
  return data.access_token;
}

export const gmailAdapter: SenderAdapter = {
  kind: "gmail",
  label: "Gmail / Google Workspace",
  family: "mailbox",
  capabilities: { webhooks: false, replyPolling: true, api: true, smtp: false, termsWarning: false },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const token = await googleAccessToken(ctx);
    const raw = base64UrlEncodeString(mimeMessage(msg));
    const f = ctx.fetchFn ?? fetch;
    const res = await f("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ raw, threadId: msg.threadKey || undefined }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; threadId?: string; message?: string };
    if (!res.ok || !data.id) throw new Error(`Gmail send failed (${res.status}): ${data.message ?? "unknown error"}`);
    return { providerMessageId: data.id, threadKey: data.threadId };
  },
  async testConnection(ctx: AdapterContext) {
    try {
      const token = await googleAccessToken(ctx);
      const f = ctx.fetchFn ?? fetch;
      const res = await f("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
        headers: { authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as { emailAddress?: string };
      return res.ok
        ? { ok: true, detail: `Connected as ${data.emailAddress ?? "Gmail account"}.` }
        : { ok: false, detail: `Gmail profile check failed (${res.status}).` };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : "Connection failed" };
    }
  },
};

/** Build the Google OAuth consent URL (state + PKCE handled by the caller). */
export function googleAuthUrl(input: { clientId: string; redirectUri: string; state: string; codeChallenge: string }): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly",
    access_type: "offline",
    prompt: "consent",
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode(
  ctx: AdapterContext & { redirectUri: string; codeVerifier: string },
  code: string,
): Promise<{ refreshToken: string; email: string }> {
  const f = ctx.fetchFn ?? fetch;
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: ctx.credentials.clientId,
      client_secret: ctx.credentials.clientSecret,
      code,
      code_verifier: ctx.codeVerifier,
      redirect_uri: ctx.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string };
  if (!data.refresh_token || !data.access_token) throw new Error("Google did not return a refresh token — re-consent with prompt=consent.");
  const profile = await f("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { authorization: `Bearer ${data.access_token}` },
  });
  const p = (await profile.json().catch(() => ({}))) as { emailAddress?: string };
  return { refreshToken: data.refresh_token, email: p.emailAddress ?? "" };
}

/**
 * Poll Gmail for new messages since a historyId cursor.
 * Returns normalised events + the new cursor. Used by the inbox cron.
 */
export async function pollGmail(
  ctx: AdapterContext,
  cursor: string,
): Promise<{ events: InboundEvent[]; cursor: string }> {
  const token = await googleAccessToken(ctx);
  const f = ctx.fetchFn ?? fetch;
  const headers = { authorization: `Bearer ${token}` };
  if (!cursor) {
    const profile = await f("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers });
    const p = (await profile.json().catch(() => ({}))) as { historyId?: string };
    return { events: [], cursor: p.historyId ?? "" };
  }
  const histRes = await f(
    `https://gmail.googleapis.com/gmail/v1/users/me/history?startHistoryId=${encodeURIComponent(cursor)}&historyTypes=messageAdded`,
    { headers },
  );
  if (histRes.status === 404) {
    // History expired — reset cursor.
    const profile = await f("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers });
    const p = (await profile.json().catch(() => ({}))) as { historyId?: string };
    return { events: [], cursor: p.historyId ?? "" };
  }
  const hist = (await histRes.json().catch(() => ({}))) as {
    history?: Array<{ messagesAdded?: Array<{ message: { id: string; threadId: string } }> }>;
    historyId?: string;
  };
  const events: InboundEvent[] = [];
  for (const h of hist.history ?? []) {
    for (const added of h.messagesAdded ?? []) {
      const msgRes = await f(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${added.message.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Message-ID`,
        { headers },
      );
      const msg = (await msgRes.json().catch(() => ({}))) as {
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const hdrs = Object.fromEntries((msg.payload?.headers ?? []).map((x) => [x.name.toLowerCase(), x.value]));
      const from = hdrs["from"] ?? "";
      const emailMatch = from.match(/<([^>]+)>/) ?? from.match(/([^\s]+@[^\s]+)/);
      events.push({
        kind: "reply",
        email: emailMatch?.[1] ?? from,
        subject: hdrs["subject"],
        bodyText: msg.snippet ?? "",
        messageId: hdrs["message-id"],
        threadKey: msg.threadId ?? added.message.threadId,
        providerMessageId: msg.id,
      });
    }
  }
  return { events, cursor: hist.historyId ?? cursor };
}
