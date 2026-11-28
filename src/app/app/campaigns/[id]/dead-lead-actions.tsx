"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deadLeadDropAction, deadLeadFixEmailAction } from "../actions";

export function DeadLeadActions({ leadId, email }: { leadId: string; email: string }) {
  const [pending, startTransition] = useTransition();
  const [newEmail, setNewEmail] = useState(email);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState("");
  if (done) return <span className="text-sm text-muted-foreground">{done}</span>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="h-8 w-56" aria-label="Corrected email" />
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await deadLeadFixEmailAction(leadId, newEmail);
              setDone("Fixed and re-queued.");
            })
          }
        >
          Fix & re-queue
        </Button>
      </div>
      <div className="flex gap-2">
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Drop reason"
          className="h-8 w-56"
          aria-label="Drop reason"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await deadLeadDropAction(leadId, reason);
              setDone("Dropped.");
            })
          }
        >
          Drop lead
        </Button>
      </div>
    </div>
  );
}
