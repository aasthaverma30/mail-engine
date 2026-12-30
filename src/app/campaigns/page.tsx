import { prisma } from "@/server/db";
import Link from "next/link";
import { CreateCampaignForm } from "./CreateCampaignForm";
import { DeleteCampaignButton } from "./DeleteCampaignButton";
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

  // Sent/opened/clicked per campaign, for the overview table — same counts as
  // each campaign's own Analytics tab, just surfaced here so you don't have
  // to open every campaign to see how many emails actually went out.
  const [sentByCampaign, openedByCampaign, clickedByCampaign] = await Promise.all([
    prisma.message.groupBy({
      by: ["campaignLeadId"],
      where: { direction: "OUTBOUND", campaignLead: { isNot: null } },
      _count: true,
    }),
    prisma.message.groupBy({
      by: ["campaignLeadId"],
      where: { direction: "OUTBOUND", openedAt: { not: null }, campaignLead: { isNot: null } },
      _count: true,
    }),
    prisma.message.groupBy({
      by: ["campaignLeadId"],
      where: { direction: "OUTBOUND", clickedAt: { not: null }, campaignLead: { isNot: null } },
      _count: true,
    }),
  ]);
  const campaignLeadToCampaign = Object.fromEntries(
    (
      await prisma.campaignLead.findMany({
        where: { campaignId: { in: campaigns.map((c) => c.id) } },
        select: { id: true, campaignId: true },
      })
    ).map((cl) => [cl.id, cl.campaignId])
  );
  function sumByCampaign(rows: { campaignLeadId: string | null; _count: number }[]): Record<string, number> {
    const totals: Record<string, number> = {};
    for (const row of rows) {
      const campaignId = row.campaignLeadId && campaignLeadToCampaign[row.campaignLeadId];
      if (campaignId) totals[campaignId] = (totals[campaignId] ?? 0) + row._count;
    }
    return totals;
  }
  const sentMap = sumByCampaign(sentByCampaign);
  const openedMap = sumByCampaign(openedByCampaign);
  const clickedMap = sumByCampaign(clickedByCampaign);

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
            <th>Sent</th>
            <th>Opened</th>
            <th>Clicked</th>
            <th>Created</th>
            <th><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((c) => {
            const sent = sentMap[c.id] ?? 0;
            const opened = openedMap[c.id] ?? 0;
            const clicked = clickedMap[c.id] ?? 0;
            return (
              <tr key={c.id} className="border-b border-zinc-900">
                <td className="py-2">
                  <Link href={`/campaigns/${c.id}`} className="text-indigo-400 hover:underline">
                    {c.name}
                  </Link>
                </td>
                <td>{c.status}</td>
                <td>{c._count.campaignLeads}</td>
                <td>{sent}</td>
                <td>{opened}{sent > 0 && <span className="ml-1 text-xs text-zinc-500">({Math.round((opened / sent) * 100)}%)</span>}</td>
                <td>{clicked}{sent > 0 && <span className="ml-1 text-xs text-zinc-500">({Math.round((clicked / sent) * 100)}%)</span>}</td>
                <td>{c.createdAt.toLocaleDateString()}</td>
                <td className="text-right">
                  <DeleteCampaignButton id={c.id} name={c.name} leads={c._count.campaignLeads} />
                </td>
              </tr>
            );
          })}
          {campaigns.length === 0 && (
            <tr>
              <td colSpan={8} className="py-6 text-center text-zinc-500">
                No campaigns yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
