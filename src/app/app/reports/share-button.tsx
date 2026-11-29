"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { createShareLinkAction } from "./actions";

export function ShareLinkButton({ projectId }: { projectId: string }) {
  const [pending, startTransition] = useTransition();
  const [url, setUrl] = useState("");
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const { token } = await createShareLinkAction(projectId);
            setUrl(`${window.location.origin}/report/${token}`);
          })
        }
      >
        Create share link
      </Button>
      {url && (
        <a href={url} className="max-w-64 truncate text-sm underline" target="_blank" rel="noreferrer">
          {url}
        </a>
      )}
    </span>
  );
}
