"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function TestMailboxButton({ mailboxId }: { mailboxId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function test() {
    setBusy(true);
    const res = await fetch(`/api/mailboxes/${mailboxId}/test`, { method: "POST" });
    setBusy(false);
    const body = await res.json();
    if (!res.ok) alert(`Connection failed: ${body.error}`);
    router.refresh();
  }

  return (
    <button onClick={test} disabled={busy} className="text-xs text-indigo-400 hover:underline disabled:opacity-50">
      {busy ? "Testing…" : "Test"}
    </button>
  );
}
