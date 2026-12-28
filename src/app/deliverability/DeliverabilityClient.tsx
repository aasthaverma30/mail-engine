"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MailboxAccount, SeedInbox } from "@prisma/client";
import { Select } from "@/components/Select";

export function DeliverabilityClient({
  seeds,
  mailboxes,
}: {
  seeds: SeedInbox[];
  mailboxes: MailboxAccount[];
}) {
  const router = useRouter();
  const [mailboxId, setMailboxId] = useState(mailboxes[0]?.id ?? "");
  const [running, setRunning] = useState(false);
  const [seedForm, setSeedForm] = useState({ email: "", smtpHost: "", imapHost: "", password: "", label: "" });
  const [error, setError] = useState<string | null>(null);

  async function runTest() {
    setRunning(true);
    setError(null);
    const res = await fetch("/api/deliverability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mailboxId }),
    });
    setRunning(false);
    if (!res.ok) {
      setError((await res.json()).error);
      return;
    }
    router.refresh();
  }

  async function addSeed() {
    await fetch("/api/deliverability/seeds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "SMTP_IMAP", ...seedForm }),
    });
    setSeedForm({ email: "", smtpHost: "", imapHost: "", password: "", label: "" });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="rounded border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="mb-2 text-sm font-medium">Run a test</h2>
        <div className="flex items-center gap-2">
          <Select
            value={mailboxId}
            onChange={setMailboxId}
            className="w-64"
            options={mailboxes.map((m) => ({ value: m.id, label: m.email }))}
          />
          <button
            onClick={runTest}
            disabled={running || !mailboxId || seeds.length === 0}
            className="rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500 disabled:opacity-50"
          >
            {running ? "Sending…" : "Run new test"}
          </button>
        </div>
        {seeds.length === 0 && (
          <p className="mt-2 text-xs text-amber-400">Add at least one seed inbox below first.</p>
        )}
        {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      </div>

      <div className="rounded border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="mb-2 text-sm font-medium">Seed inboxes ({seeds.length})</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          {seeds.map((s) => (
            <span key={s.id} className="rounded bg-zinc-800 px-2 py-1 text-xs">
              {s.label ?? s.email}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <input
            placeholder="label (e.g. Gmail seed)"
            className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
            value={seedForm.label}
            onChange={(e) => setSeedForm({ ...seedForm, label: e.target.value })}
          />
          <input
            placeholder="seed@gmail.com"
            className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
            value={seedForm.email}
            onChange={(e) => setSeedForm({ ...seedForm, email: e.target.value })}
          />
          <input
            placeholder="smtp host"
            className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
            value={seedForm.smtpHost}
            onChange={(e) => setSeedForm({ ...seedForm, smtpHost: e.target.value })}
          />
          <input
            placeholder="imap host"
            className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
            value={seedForm.imapHost}
            onChange={(e) => setSeedForm({ ...seedForm, imapHost: e.target.value })}
          />
          <input
            type="password"
            placeholder="app password"
            className="col-span-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
            value={seedForm.password}
            onChange={(e) => setSeedForm({ ...seedForm, password: e.target.value })}
          />
        </div>
        <button onClick={addSeed} className="mt-2 rounded bg-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-600">
          + Add seed
        </button>
      </div>
    </div>
  );
}
