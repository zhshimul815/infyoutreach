import type { AdapterContext, InboundEvent, OutboundMessage, SenderAdapter } from "./types";
import { escapeHtmlToBody } from "./types";

/**
 * Outlook / Microsoft 365 adapter — Microsoft Graph.
 * Mailbox credentials: { clientId, clientSecret, refreshToken, tenantId? }.
 */

export async function microsoftAccessToken(ctx: AdapterContext): Promise<string> {
  const tenant = ctx.credentials.tenantId || "common";
  const f = ctx.fetchFn ?? fetch;
  const res = await f(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: ctx.credentials.clientId,
      client_secret: ctx.credentials.clientSecret,
      refresh_token: ctx.credentials.refreshToken,
      grant_type: "refresh_token",
      scope: "https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Mail.Read offline_access",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(`Microsoft OAuth failed (${res.status}): ${data.error_description ?? "token refresh rejected — reconnect the mailbox"}`);
  }
  return data.access_token;
}

export const outlookAdapter: SenderAdapter = {
  kind: "outlook",
  label: "Outlook / Microsoft 365",
  family: "mailbox",
  capabilities: { webhooks: false, replyPolling: true, api: true, smtp: false, termsWarning: false },
  async send(ctx: AdapterContext, msg: OutboundMessage) {
    const token = await microsoftAccessToken(ctx);
    const f = ctx.fetchFn ?? fetch;
    const payload: Record<string, unknown> = {
      message: {
        subject: msg.subject,
        body: { contentType: "HTML", content: msg.html ?? escapeHtmlToBody(msg.text) },
        toRecipients: [{ emailAddress: { address: msg.to } }],
        replyTo: msg.replyTo ? [{ emailAddress: { address: msg.replyTo } }] : undefined,
      },
      saveToSentItems: true,
    };
    const res = await f("https://graph.microsoft.com/v1.0/me/sendMail", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok && res.status !== 202) {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(`Graph sendMail failed (${res.status}): ${data.error?.message ?? "unknown error"}`);
    }
    // sendMail returns no id; the thread key is best-effort (conversationId is
    // assigned server-side) — replies are matched by subject + participants.
    return { providerMessageId: "", threadKey: msg.threadKey };
  },
  async testConnection(ctx: AdapterContext) {
    try {
      const token = await microsoftAccessToken(ctx);
      const f = ctx.fetchFn ?? fetch;
      const res = await f("https://graph.microsoft.com/v1.0/me", { headers: { authorization: `Bearer ${token}` } });
      const data = (await res.json().catch(() => ({}))) as { mail?: string; userPrincipalName?: string };
      return res.ok
        ? { ok: true, detail: `Connected as ${data.mail ?? data.userPrincipalName ?? "Microsoft account"}.` }
        : { ok: false, detail: `Graph profile check failed (${res.status}).` };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : "Connection failed" };
    }
  },
};

export function microsoftAuthUrl(input: { clientId: string; redirectUri: string; state: string; codeChallenge: string; tenantId?: string }): string {
  const tenant = input.tenantId || "common";
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    response_mode: "query",
    scope: "https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Mail.Read offline_access",
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
  });
  return `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/auth?${params.toString()}`;
}

/** Poll Graph for messages received since an ISO timestamp cursor. */
export async function pollOutlook(
  ctx: AdapterContext,
  cursor: string,
): Promise<{ events: InboundEvent[]; cursor: string }> {
  const token = await microsoftAccessToken(ctx);
  const f = ctx.fetchFn ?? fetch;
  const since = cursor || new Date(Date.now() - 24 * 3600_000).toISOString();
  const url =
    "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$select=from,subject,bodyPreview,conversationId,receivedDateTime,internetMessageId" +
    `&$filter=${encodeURIComponent(`receivedDateTime gt ${since}`)}&$top=50&$orderby=receivedDateTime asc`;
  const res = await f(url, { headers: { authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as {
    value?: Array<{
      from?: { emailAddress?: { address?: string } };
      subject?: string;
      bodyPreview?: string;
      conversationId?: string;
      receivedDateTime?: string;
      internetMessageId?: string;
    }>;
  };
  const events: InboundEvent[] = (data.value ?? []).map((m) => ({
    kind: "reply" as const,
    email: m.from?.emailAddress?.address ?? "",
    subject: m.subject,
    bodyText: m.bodyPreview ?? "",
    messageId: m.internetMessageId,
    threadKey: m.conversationId,
    receivedAt: m.receivedDateTime,
  }));
  const last = data.value?.[data.value.length - 1]?.receivedDateTime;
  return { events, cursor: last ?? since };
}
