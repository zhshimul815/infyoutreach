/** DNS deliverability checks (plan §7) via DNS-over-HTTPS. */

export interface DnsCheckResult {
  domain: string;
  spf: { found: boolean; record: string; fix: string };
  dmarc: { found: boolean; record: string; fix: string };
  dkim: { checkedSelectors: string[]; foundSelectors: string[]; note: string };
}

async function txtRecords(name: string, fetchFn: typeof fetch): Promise<string[]> {
  try {
    const res = await fetchFn(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`, {
      headers: { accept: "application/dns-json" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { Answer?: Array<{ data: string }> };
    return (data.Answer ?? []).map((a) => a.data.replace(/"/g, ""));
  } catch {
    return [];
  }
}

const DKIM_SELECTORS: Record<string, string[]> = {
  gmail: ["google"],
  outlook: ["selector1", "selector2"],
  ses: ["ses"],
  resend: ["resend"],
  brevo: ["mail", "brevo"],
  mailersend: ["mlsend2", "mailersend"],
};

export async function checkDns(domain: string, providerKind = "", fetchFn: typeof fetch = fetch): Promise<DnsCheckResult> {
  const rootTxt = await txtRecords(domain, fetchFn);
  const spfRecord = rootTxt.find((t) => t.startsWith("v=spf1")) ?? "";
  const dmarcTxt = await txtRecords(`_dmarc.${domain}`, fetchFn);
  const dmarcRecord = dmarcTxt.find((t) => t.startsWith("v=DMARC1")) ?? "";

  const selectors = DKIM_SELECTORS[providerKind] ?? ["google", "selector1", "default"];
  const foundSelectors: string[] = [];
  for (const sel of selectors) {
    const recs = await txtRecords(`${sel}._domainkey.${domain}`, fetchFn);
    if (recs.some((t) => t.includes("v=DKIM1") || t.includes("p="))) foundSelectors.push(sel);
  }

  return {
    domain,
    spf: {
      found: !!spfRecord,
      record: spfRecord,
      fix: spfRecord
        ? ""
        : `Add a TXT record at ${domain}: "v=spf1 include:<your provider's SPF include> ~all" — see your provider's domain setup page for the exact include.`,
    },
    dmarc: {
      found: !!dmarcRecord,
      record: dmarcRecord,
      fix: dmarcRecord
        ? ""
        : `Add a TXT record at _dmarc.${domain}: "v=DMARC1; p=none; rua=mailto:you@${domain}" — start at p=none, move to quarantine/reject once reports look clean.`,
    },
    dkim: {
      checkedSelectors: selectors,
      foundSelectors,
      note:
        foundSelectors.length > 0
          ? `DKIM record found for selector(s): ${foundSelectors.join(", ")}.`
          : "No DKIM record found for the common selectors — enable DKIM in your provider and publish the exact record they give you.",
    },
  };
}
