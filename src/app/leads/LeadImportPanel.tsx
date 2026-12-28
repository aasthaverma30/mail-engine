"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LeadImportPanel({ campaigns }: { campaigns: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? "");
  const [csvText, setCsvText] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  async function importCsvText(text: string) {
    if (!campaignId) {
      setResult("Create a campaign first — leads are imported into a campaign's list.");
      return;
    }
    setImporting(true);
    setResult(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/leads`, {
        method: "POST",
        headers: { "Content-Type": "text/csv" },
        body: text,
      });
      const body = await res.json();
      setResult(res.ok ? `Imported ${body.imported}, skipped ${body.skipped}` : body.error);
      router.refresh();
    } finally {
      setImporting(false);
    }
  }

  async function importFile(file: File) {
    const text = await file.text();
    await importCsvText(text);
  }

  return (
    <div className="mb-8">
      <button
        onClick={() => setOpen((v) => !v)}
        className="rounded bg-indigo-600 px-3 py-2 text-sm hover:bg-indigo-500 disabled:opacity-50"
        disabled={campaigns.length === 0}
        title={campaigns.length === 0 ? "Create a campaign first" : undefined}
      >
        + Import leads
      </button>

      {open && (
        <div className="mt-3 max-w-xl rounded border border-zinc-700 bg-zinc-900 p-4">
          <label className="mb-3 block text-sm">
            <span className="mb-1 block text-zinc-400">Import into campaign/list</span>
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <p className="mb-2 text-xs text-zinc-400">
            Upload a CSV (e.g. exported from Apollo) with headers: email,firstName,lastName,company,title,website,linkedin,phone
            (extra columns become personalization tokens) — or paste CSV text below.
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importFile(file);
              e.target.value = "";
            }}
            className="mb-3 block text-sm text-zinc-400 file:mr-3 file:rounded file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-sm file:text-white hover:file:bg-indigo-500"
          />
          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"email,firstName,company\njane@acme.com,Jane,Acme Inc"}
            className="w-full rounded border border-zinc-700 bg-zinc-800 p-2 font-mono text-xs"
            rows={5}
          />
          <button
            onClick={() => importCsvText(csvText)}
            disabled={importing || !csvText.trim()}
            className="mt-2 rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500 disabled:opacity-50"
          >
            {importing ? "Importing…" : "Import pasted CSV"}
          </button>
          {result && <p className="mt-2 text-xs text-zinc-400">{result}</p>}
        </div>
      )}
    </div>
  );
}
