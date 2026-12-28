"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function WarmupToggleButton({ mailboxId, enabled }: { mailboxId: string; enabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    await fetch(`/api/mailboxes/${mailboxId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ warmupEnabled: !enabled }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={`rounded px-2 py-0.5 text-xs disabled:opacity-50 ${
        enabled ? "bg-emerald-900 text-emerald-300 hover:bg-emerald-800" : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700"
      }`}
    >
      {busy ? "…" : enabled ? "Auto warmup: ON" : "Auto warmup: OFF"}
    </button>
  );
}
