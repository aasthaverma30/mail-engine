import { prisma } from "@/server/db";
import { WarmupPoolsClient } from "./WarmupPoolsClient";

export const dynamic = "force-dynamic";

export default async function WarmupPage() {
  const [pools, mailboxes, recentExchanges] = await Promise.all([
    prisma.warmupPool.findMany({
      include: { members: { include: { mailbox: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.mailboxAccount.findMany({ orderBy: { email: "asc" } }),
    prisma.warmupExchange.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { fromMailbox: { select: { email: true } }, toMailbox: { select: { email: true } } },
    }),
  ]);

  return (
    <div className="p-8 max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold">Warmup</h1>
      <p className="mb-6 text-sm text-zinc-400">
        Pools of mailboxes that email each other on a schedule, open/read, sometimes reply, and rescue
        messages that land in spam — this is what builds and protects sender reputation before (and
        during) real campaign sending.
      </p>

      <WarmupPoolsClient pools={pools} mailboxes={mailboxes} />

      <h2 className="mb-2 mt-10 text-sm font-medium text-zinc-300">Recent warmup activity</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">From</th>
            <th>To</th>
            <th>Status</th>
            <th>Landed</th>
            <th>Scheduled for</th>
          </tr>
        </thead>
        <tbody>
          {recentExchanges.map((ex) => {
            const statusColor: Record<string, string> = {
              SENT: "bg-zinc-800 text-zinc-300",
              OPENED: "bg-sky-900 text-sky-300",
              RESCUED: "bg-amber-900 text-amber-300",
              REPLIED: "bg-green-900 text-green-300",
              FAILED: "bg-red-900 text-red-300",
              SCHEDULED: "bg-zinc-800 text-zinc-500",
            };
            return (
              <tr key={ex.id} className="border-b border-zinc-900">
                <td className="py-2">{ex.fromMailbox.email}</td>
                <td>{ex.toMailbox.email}</td>
                <td>
                  <span className={`rounded px-2 py-0.5 text-xs ${statusColor[ex.status] ?? "bg-zinc-800 text-zinc-400"}`}>
                    {ex.status}
                  </span>
                </td>
                <td>{ex.landedFolder}</td>
                <td>{ex.scheduledFor.toLocaleString()}</td>
              </tr>
            );
          })}
          {recentExchanges.length === 0 && (
            <tr>
              <td colSpan={5} className="py-6 text-center text-zinc-500">
                No warmup activity yet — create a pool and add mailboxes to it.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
