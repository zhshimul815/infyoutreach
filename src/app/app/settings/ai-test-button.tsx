"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
/** Test-connection: reads the provider/model/base-url currently in the form
 *  (via the enclosing form) and posts to /api/ai/test, which uses the saved
 *  encrypted key when no new key was typed. Shows the real provider error. */
export function AiTestButton() {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={async (e) => {
        const form = (e.currentTarget as HTMLButtonElement).closest("form");
        if (!form) return;
        const fd = new FormData(form);
        setBusy(true); setMsg("Testing…");
        try {
          const res = await fetch("/api/ai/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: fd.get("provider"), model: fd.get("model"), baseUrl: fd.get("baseUrl"), apiKey: fd.get("apiKey") }) });
          const data = (await res.json()) as { ok?: boolean; error?: string; sample?: string };
          setMsg(data.ok ? `Connected — provider replied: ${data.sample ?? "OK"}` : `Failed: ${data.error ?? "unknown error"}`);
        } catch (err) { setMsg(`Failed: ${err instanceof Error ? err.message : "network error"}`); }
        setBusy(false);
      }}>Test connection</Button>
      {msg ? <span className="text-xs text-muted-foreground">{msg}</span> : null}
    </span>
  );
}
