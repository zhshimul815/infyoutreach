"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { testMailboxAction } from "./actions";

export function TestButton({ mailboxId }: { mailboxId: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState("");
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await testMailboxAction(mailboxId);
            setResult(r.ok ? `OK — ${r.detail}` : `Failed — ${r.detail}`);
          })
        }
      >
        {pending ? "Testing…" : "Test connection"}
      </Button>
      {result && <span className="text-xs text-muted-foreground">{result}</span>}
    </span>
  );
}
