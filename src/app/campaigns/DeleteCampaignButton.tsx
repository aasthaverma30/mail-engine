"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteCampaignButton({ id, name, leads }: { id: string; name: string; leads: number }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    const ok = window.confirm(
      `Delete campaign "${name.trim()}"? This removes its steps and its ${leads} campaign lead entries, and cannot be undone. Your imported leads and Unibox emails are kept.`
    );
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(typeof body?.error === "string" ? body.error : `Delete failed (${res.status})`);
      }
      router.refresh();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      aria-label={`Delete campaign ${name.trim()}`}
      className="text-xs text-red-400 hover:underline disabled:opacity-50"
    >
      {deleting ? "Deleting…" : "Delete"}
    </button>
  );
}
