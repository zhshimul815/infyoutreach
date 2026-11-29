"use client";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { importContactsAction, type ImportRow, type ImportSummary } from "./actions";

/** Tiny CSV parser that handles quoted fields and embedded commas/newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const FIELD_OPTIONS = [
  { value: "", label: "— ignore —" },
  { value: "email", label: "Email" },
  { value: "name", label: "Name" },
  { value: "website", label: "Website" },
  { value: "company", label: "Company" },
  { value: "custom:targetPage", label: "Target page" },
  { value: "custom:brokenUrl", label: "Broken URL" },
  { value: "custom:dr", label: "DR / DA" },
  { value: "custom:traffic", label: "Traffic" },
];

const PRESETS: Record<string, Record<string, string>> = {
  generic: {},
  ahrefs: { "Referring domain": "website", "Domain Rating": "custom:dr", Traffic: "custom:traffic" },
  semrush: { Domain: "website", Authority: "custom:dr", Traffic: "custom:traffic" },
  moz: { Domain: "website", "Domain Authority": "custom:dr" },
  buzzstream: { Email: "email", Name: "name", Website: "website" },
  pitchbox: { Email: "email", "First Name": "name", Website: "website" },
  instantly: { Email: "email", firstName: "name", companyName: "company" },
};

export function ImportWizard({ lists }: { lists: Array<{ id: string; name: string }> }) {
  const [raw, setRaw] = useState("");
  const [filename, setFilename] = useState("");
  const [preset, setPreset] = useState("generic");
  const [mapping, setMapping] = useState<Record<number, string>>({});
  const [source, setSource] = useState("csv");
  const [listChoice, setListChoice] = useState("");
  const [newListName, setNewListName] = useState("");
  const [dedupeDomains, setDedupeDomains] = useState(false);
  const [checkMx, setCheckMx] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const parsed = useMemo(() => (raw ? parseCsv(raw) : []), [raw]);
  const headers = parsed[0] ?? [];
  const dataRows = parsed.slice(1);

  function applyPreset(name: string, hdrs: string[]) {
    setPreset(name);
    const presetMap = PRESETS[name] ?? {};
    const next: Record<number, string> = {};
    hdrs.forEach((h, i) => {
      if (presetMap[h]) next[i] = presetMap[h];
      else if (/e-?mail/i.test(h)) next[i] = "email";
      else if (/^name|first/i.test(h)) next[i] = "name";
      else if (/web|domain|url/i.test(h)) next[i] = "website";
      else if (/company/i.test(h)) next[i] = "company";
    });
    setMapping(next);
  }

  function buildRows(): ImportRow[] | null {
    const emailIdx = Object.entries(mapping).find(([, v]) => v === "email")?.[0];
    if (emailIdx === undefined) {
      setError("Map one column to Email first.");
      return null;
    }
    return dataRows.map((cells) => {
      const row: ImportRow = { email: "", custom: {} };
      for (const [idxStr, field] of Object.entries(mapping)) {
        const value = (cells[Number(idxStr)] ?? "").trim();
        if (!field || !value) continue;
        if (field === "email") row.email = value;
        else if (field === "name") row.name = value;
        else if (field === "website") row.website = value;
        else if (field === "company") row.company = value;
        else if (field.startsWith("custom:")) (row.custom as Record<string, string>)[field.slice(7)] = value;
      }
      return row;
    }).filter((r) => r.email);
  }

  function runImport() {
    const rows = buildRows();
    if (!rows) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await importContactsAction({
          rows,
          source,
          filename,
          listId: listChoice || undefined,
          newListName: newListName || undefined,
          dedupeDomains,
          checkMx,
        });
        setSummary(result);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Import failed");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Import contacts</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Only import people you have a legitimate reason to contact — never buy or scrape lists. Imports are checked
          against the suppression list and deduped automatically.
        </p>
        <div className="space-y-2">
          <Label htmlFor="csvfile">CSV file</Label>
          <Input
            id="csvfile"
            type="file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setFilename(file.name);
              setSource("csv");
              const text = await file.text();
              setRaw(text);
              const hdrs = parseCsv(text)[0] ?? [];
              applyPreset(preset, hdrs);
            }}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="paste">…or paste rows from a spreadsheet</Label>
          <Textarea
            id="paste"
            rows={3}
            placeholder={"email,name,website\nerin@blog.test,Erin,https://blog.test"}
            onChange={(e) => {
              setRaw(e.target.value);
              setSource("paste");
              const hdrs = parseCsv(e.target.value)[0] ?? [];
              applyPreset(preset, hdrs);
            }}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="preset">Column preset (SEO tool exports)</Label>
          <select
            id="preset"
            className="w-full rounded-md border bg-background px-2 py-2 text-sm"
            value={preset}
            onChange={(e) => applyPreset(e.target.value, headers)}
          >
            <option value="generic">Generic / auto-detect</option>
            <option value="ahrefs">Ahrefs export</option>
            <option value="semrush">Semrush export</option>
            <option value="moz">Moz export</option>
            <option value="buzzstream">BuzzStream export</option>
            <option value="pitchbox">Pitchbox export</option>
            <option value="instantly">Instantly export</option>
          </select>
        </div>

        {headers.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Map columns — {dataRows.length} data rows</p>
            {headers.map((h, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span className="w-36 truncate">{h}</span>
                <select
                  className="flex-1 rounded-md border bg-background px-2 py-1.5"
                  value={mapping[i] ?? ""}
                  onChange={(e) => setMapping({ ...mapping, [i]: e.target.value })}
                >
                  {FIELD_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                <span className="w-40 truncate text-xs text-muted-foreground">{dataRows[0]?.[i] ?? ""}</span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="list">Add to list</Label>
            <select id="list" className="w-full rounded-md border bg-background px-2 py-2 text-sm" value={listChoice} onChange={(e) => setListChoice(e.target.value)}>
              <option value="">No list</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="newlist">…or new list name</Label>
            <Input id="newlist" value={newListName} onChange={(e) => setNewListName(e.target.value)} />
          </div>
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={dedupeDomains} onCheckedChange={(v) => setDedupeDomains(!!v)} />
            One contact per domain (right for backlink campaigns)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={checkMx} onCheckedChange={(v) => setCheckMx(!!v)} />
            Check MX records during import (slower, catches dead domains)
          </label>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {summary && (
          <p className="rounded-md bg-muted px-3 py-2 text-sm">
            Imported {summary.imported} of {summary.total} — {summary.duplicates} duplicates, {summary.invalid} invalid,{" "}
            {summary.suppressed} already suppressed.
          </p>
        )}
        <Button onClick={runImport} disabled={pending || dataRows.length === 0} size="sm">
          {pending ? "Importing…" : `Import ${dataRows.length || ""} rows`}
        </Button>
      </CardContent>
    </Card>
  );
}
