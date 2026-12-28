"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function CreateCampaignForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    const res = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setSaving(false);
    const body = await res.json();
    if (res.ok) router.push(`/campaigns/${body.campaign.id}`);
  }

  return (
    <div className="flex gap-2">
      <input
        placeholder="Campaign name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-64 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm"
      />
      <button
        onClick={create}
        disabled={saving}
        className="rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500 disabled:opacity-50"
      >
        + New campaign
      </button>
    </div>
  );
}
