import { Badge } from "@/components/ui/badge";

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const STATUS_VARIANTS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  active: "default",
  sent: "default",
  delivered: "default",
  live: "default",
  replied: "default",
  interested: "default",
  won: "default",
  "bounced-hard": "destructive",
  dead: "destructive",
  lost: "destructive",
  "not-interested": "destructive",
  failed: "destructive",
  paused: "outline",
  "paused-ooo": "outline",
  draft: "secondary",
  "pending-review": "secondary",
  queued: "secondary",
  prospect: "secondary",
  pitched: "secondary",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge variant={STATUS_VARIANTS[status] ?? "outline"}>{status}</Badge>;
}

export function pct(numerator: number, denominator: number): string {
  if (!denominator) return "—";
  return `${Math.round((numerator / denominator) * 100)}%`;
}
