import { prisma } from "@/server/db";
import { AddMailboxForm } from "./AddMailboxForm";
import { TestMailboxButton } from "./TestMailboxButton";
import { WarmupToggleButton } from "./WarmupToggleButton";
import { WarmupStageBadge, HealthScoreBar } from "../warmup/WarmupStageBadge";
import { computeWarmupStage } from "@/server/warmup/stage";

export const dynamic = "force-dynamic";

export default async function MailboxesPage() {
  const mailboxes = await prisma.mailboxAccount.findMany({
    orderBy: { createdAt: "desc" },
    include: { warmupMemberships: { orderBy: { joinedAt: "asc" }, take: 1 } },
  });

  return (
    <div className="p-8 max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold">Email Accounts</h1>
      <p className="mb-6 text-sm text-zinc-400">
        Connect the mailboxes that send your campaigns and warm up your sender reputation.
      </p>

      <div className="mb-8 flex gap-3">
        <a href="/api/mailboxes/google" className="rounded bg-zinc-800 px-3 py-2 text-sm hover:bg-zinc-700">
          + Connect Google Workspace
        </a>
        <a href="/api/mailboxes/microsoft" className="rounded bg-zinc-800 px-3 py-2 text-sm hover:bg-zinc-700">
          + Connect Microsoft 365
        </a>
      </div>

      <AddMailboxForm />

      <table className="mt-8 w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">Email</th>
            <th>Provider</th>
            <th>Status</th>
            <th>Health</th>
            <th>Daily cap</th>
            <th>Warmup</th>
            <th>Sending</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {mailboxes.map((m) => (
            <tr key={m.id} className="border-b border-zinc-900">
              <td className="py-2">{m.email}</td>
              <td>{m.provider}</td>
              <td>
                <span
                  className={`rounded px-2 py-0.5 text-xs ${
                    m.status === "ACTIVE"
                      ? "bg-green-900 text-green-300"
                      : m.status === "ERROR"
                        ? "bg-red-900 text-red-300"
                        : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {m.status}
                </span>
              </td>
              <td>
                <HealthScoreBar score={m.healthScore} />
              </td>
              <td>{m.dailyCap}/day</td>
              <td>
                <div className="flex items-center gap-2">
                  <WarmupStageBadge
                    stage={computeWarmupStage(m, m.warmupMemberships[0]?.joinedAt ?? null)}
                  />
                  <WarmupToggleButton mailboxId={m.id} enabled={m.warmupEnabled} />
                </div>
              </td>
              <td>{m.sendingEnabled ? "on" : "off"}</td>
              <td>
                <TestMailboxButton mailboxId={m.id} />
              </td>
            </tr>
          ))}
          {mailboxes.length === 0 && (
            <tr>
              <td colSpan={8} className="py-6 text-center text-zinc-500">
                No mailboxes yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
