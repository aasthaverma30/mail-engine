import { prisma } from "@/server/db";
import Link from "next/link";
import { CreateCampaignForm } from "./CreateCampaignForm";
import { WarmupStageBadge, HealthScoreBar } from "../warmup/WarmupStageBadge";
import { computeWarmupStage } from "@/server/warmup/stage";

export const dynamic = "force-dynamic";

export default async function CampaignsPage() {
  const [campaigns, mailboxes] = await Promise.all([
    prisma.campaign.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { campaignLeads: true } } },
    }),
    prisma.mailboxAccount.findMany({
      orderBy: { email: "asc" },
      include: { warmupMemberships: { orderBy: { joinedAt: "asc" }, take: 1 } },
    }),
  ]);

  return (
    <div className="p-8 max-w-4xl">
      <h1 className="mb-1 text-xl font-semibold">Campaigns</h1>
      <p className="mb-6 text-sm text-zinc-400">Sequences that send to your imported leads.</p>

      {mailboxes.length > 0 && (
        <div className="mb-8 rounded border border-zinc-800 bg-zinc-900 p-4">
          <h2 className="mb-3 text-sm font-medium text-zinc-300">Mailbox health</h2>
          <div className="flex flex-wrap gap-3">
            {mailboxes.map((m) => {
              const stage = computeWarmupStage(m, m.warmupMemberships[0]?.joinedAt ?? null);
              return (
                <Link
                  key={m.id}
                  href="/mailboxes"
                  className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2 hover:border-zinc-700"
                >
                  <div className="mb-1 flex items-center gap-2 text-xs">
                    <span>{m.email}</span>
                    <HealthScoreBar score={m.healthScore} />
                  </div>
                  <WarmupStageBadge stage={stage} />
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <CreateCampaignForm />

      <table className="mt-8 w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">Name</th>
            <th>Status</th>
            <th>Leads</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((c) => (
            <tr key={c.id} className="border-b border-zinc-900">
              <td className="py-2">
                <Link href={`/campaigns/${c.id}`} className="text-indigo-400 hover:underline">
                  {c.name}
                </Link>
              </td>
              <td>{c.status}</td>
              <td>{c._count.campaignLeads}</td>
              <td>{c.createdAt.toLocaleDateString()}</td>
            </tr>
          ))}
          {campaigns.length === 0 && (
            <tr>
              <td colSpan={4} className="py-6 text-center text-zinc-500">
                No campaigns yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
