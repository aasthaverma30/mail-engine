"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MailboxAccount, WarmupPool, WarmupPoolMember } from "@prisma/client";
import { computeWarmupStage } from "@/server/warmup/stage";
import { WarmupStageBadge, HealthScoreBar } from "./WarmupStageBadge";

type PoolWithMembers = WarmupPool & { members: (WarmupPoolMember & { mailbox: MailboxAccount })[] };

export function WarmupPoolsClient({
  pools,
  mailboxes,
}: {
  pools: PoolWithMembers[];
  mailboxes: MailboxAccount[];
}) {
  const router = useRouter();
  const [newPoolName, setNewPoolName] = useState("");
  const [selected, setSelected] = useState<Record<string, string[]>>({});

  async function createPool() {
    if (!newPoolName.trim()) return;
    await fetch("/api/warmup-pools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newPoolName }),
    });
    setNewPoolName("");
    router.refresh();
  }

  async function addMembers(poolId: string) {
    const ids = selected[poolId] ?? [];
    if (ids.length === 0) return;
    await fetch(`/api/warmup-pools/${poolId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mailboxIds: ids }),
    });
    setSelected({ ...selected, [poolId]: [] });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        <input
          placeholder="New pool name (e.g. Main warmup pool)"
          value={newPoolName}
          onChange={(e) => setNewPoolName(e.target.value)}
          className="w-72 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm"
        />
        <button onClick={createPool} className="rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500">
          + Create pool
        </button>
      </div>

      {pools.map((pool) => {
        const memberIds = new Set(pool.members.map((m) => m.mailboxId));
        const available = mailboxes.filter((m) => !memberIds.has(m.id));
        return (
          <div key={pool.id} className="rounded border border-zinc-800 bg-zinc-900 p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-medium">{pool.name}</h3>
              <span className="text-xs text-zinc-500">
                {pool.dailyVolumePerMailbox}/mailbox/day · {Math.round(pool.replyProbability * 100)}% reply rate
              </span>
            </div>
            <div className="mb-3 flex flex-wrap gap-3">
              {pool.members.map((m) => {
                const stage = computeWarmupStage(m.mailbox, m.joinedAt);
                return (
                  <div key={m.id} className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2">
                    <div className="mb-1 flex items-center gap-2 text-xs">
                      <span>{m.mailbox.email}</span>
                      <HealthScoreBar score={m.mailbox.healthScore} />
                    </div>
                    <WarmupStageBadge stage={stage} />
                  </div>
                );
              })}
              {pool.members.length === 0 && <span className="text-xs text-zinc-500">No members yet</span>}
            </div>
            {available.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  multiple
                  className="h-20 flex-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs"
                  value={selected[pool.id] ?? []}
                  onChange={(e) =>
                    setSelected({
                      ...selected,
                      [pool.id]: Array.from(e.target.selectedOptions).map((o) => o.value),
                    })
                  }
                >
                  {available.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.email}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => addMembers(pool.id)}
                  className="rounded bg-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-600"
                >
                  Add selected
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
