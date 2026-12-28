"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AddMailboxForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    email: "",
    fromName: "",
    password: "",
    smtpHost: "",
    smtpPort: 587,
    imapHost: "",
    imapPort: 993,
    dailyCap: 20,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/mailboxes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "SMTP_IMAP", ...form, fromName: form.fromName || undefined }),
    });
    setSaving(false);
    if (!res.ok) {
      const body = await res.json();
      setError(JSON.stringify(body.error));
      return;
    }
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded bg-indigo-600 px-3 py-2 text-sm hover:bg-indigo-500">
        + Add SMTP/IMAP mailbox
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md rounded border border-zinc-800 bg-zinc-900 p-4 text-sm">
      <h2 className="mb-3 font-medium">Add SMTP/IMAP mailbox</h2>
      <div className="grid grid-cols-2 gap-2">
        <input
          placeholder="email@yourdomain.com"
          className="col-span-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
        />
        <input
          placeholder="display name (e.g. Aastha Verma)"
          className="col-span-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.fromName}
          onChange={(e) => setForm({ ...form, fromName: e.target.value })}
        />
        <input
          type="password"
          placeholder="app password"
          className="col-span-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
        />
        <input
          placeholder="smtp.yourhost.com"
          className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.smtpHost}
          onChange={(e) => setForm({ ...form, smtpHost: e.target.value })}
          required
        />
        <input
          type="number"
          placeholder="587"
          className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.smtpPort}
          onChange={(e) => setForm({ ...form, smtpPort: Number(e.target.value) })}
        />
        <input
          placeholder="imap.yourhost.com"
          className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.imapHost}
          onChange={(e) => setForm({ ...form, imapHost: e.target.value })}
          required
        />
        <input
          type="number"
          placeholder="993"
          className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.imapPort}
          onChange={(e) => setForm({ ...form, imapPort: Number(e.target.value) })}
        />
        <input
          type="number"
          placeholder="daily cap"
          className="col-span-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
          value={form.dailyCap}
          onChange={(e) => setForm({ ...form, dailyCap: Number(e.target.value) })}
        />
      </div>
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={saving} className="rounded bg-indigo-600 px-3 py-1.5 hover:bg-indigo-500">
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded px-3 py-1.5 text-zinc-400 hover:bg-zinc-800">
          Cancel
        </button>
      </div>
    </form>
  );
}
