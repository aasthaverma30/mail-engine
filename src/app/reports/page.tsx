import { prisma } from "@/server/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

function pct(numerator: number, denominator: number): string {
  if (denominator === 0) return "—";
  return `${Math.round((numerator / denominator) * 100)}%`;
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900 p-4">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="text-2xl font-semibold text-zinc-100">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-zinc-600">{sub}</div>}
    </div>
  );
}

export default async function ReportsPage() {
  const [campaigns, mailboxes] = await Promise.all([
    prisma.campaign.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.mailboxAccount.findMany({ orderBy: { email: "asc" } }),
  ]);

  // Overall, across every campaign.
  const totalSent = await prisma.message.count({ where: { direction: "OUTBOUND", sentAt: { not: null } } });
  const totalOpened = await prisma.message.count({ where: { direction: "OUTBOUND", openedAt: { not: null } } });
  const totalClicked = await prisma.message.count({ where: { direction: "OUTBOUND", clickedAt: { not: null } } });
  const totalLeads = await prisma.campaignLead.count();
  const totalReplied = await prisma.campaignLead.count({ where: { status: "REPLIED" } });

  // Per campaign (N+1 is fine at this scale — an internal tool with a handful of campaigns).
  const perCampaign = await Promise.all(
    campaigns.map(async (c) => {
      const sent = await prisma.message.count({
        where: { campaignLead: { campaignId: c.id }, direction: "OUTBOUND", sentAt: { not: null } },
      });
      const opened = await prisma.message.count({
        where: { campaignLead: { campaignId: c.id }, direction: "OUTBOUND", openedAt: { not: null } },
      });
      const clicked = await prisma.message.count({
        where: { campaignLead: { campaignId: c.id }, direction: "OUTBOUND", clickedAt: { not: null } },
      });
      const leads = await prisma.campaignLead.count({ where: { campaignId: c.id } });
      const replied = await prisma.campaignLead.count({ where: { campaignId: c.id, status: "REPLIED" } });
      return { campaign: c, sent, opened, clicked, leads, replied };
    })
  );

  // Per mailbox (useful for spotting a mailbox that's quietly underperforming).
  const [sentByMailbox, openedByMailbox, clickedByMailbox] = await Promise.all([
    prisma.message.groupBy({ by: ["mailboxId"], where: { direction: "OUTBOUND", sentAt: { not: null } }, _count: true }),
    prisma.message.groupBy({ by: ["mailboxId"], where: { direction: "OUTBOUND", openedAt: { not: null } }, _count: true }),
    prisma.message.groupBy({ by: ["mailboxId"], where: { direction: "OUTBOUND", clickedAt: { not: null } }, _count: true }),
  ]);
  const sentMap = Object.fromEntries(sentByMailbox.map((r) => [r.mailboxId, r._count]));
  const openedMap = Object.fromEntries(openedByMailbox.map((r) => [r.mailboxId, r._count]));
  const clickedMap = Object.fromEntries(clickedByMailbox.map((r) => [r.mailboxId, r._count]));

  return (
    <div className="space-y-8 p-6">
      <div>
        <h1 className="text-lg font-semibold text-zinc-100">Reports</h1>
        <p className="text-sm text-zinc-500">Open rate, click rate and reply rate across every campaign, computed live from tracked sends.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Sent" value={totalSent} />
        <Stat label="Open rate" value={pct(totalOpened, totalSent)} sub={`${totalOpened} opened`} />
        <Stat label="Click rate" value={pct(totalClicked, totalSent)} sub={`${totalClicked} clicked`} />
        <Stat label="Reply rate" value={pct(totalReplied, totalLeads)} sub={`${totalReplied} of ${totalLeads} leads`} />
        <Stat label="Bounce rate" value="Not tracked yet" sub="No bounce detection wired up" />
        <Stat label="Active campaigns" value={campaigns.filter((c) => c.status === "ACTIVE").length} sub={`${campaigns.length} total`} />
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium text-zinc-300">By campaign</h2>
        <div className="overflow-x-auto rounded border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-900 text-xs text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">Campaign</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Sent</th>
                <th className="px-3 py-2 font-medium">Open rate</th>
                <th className="px-3 py-2 font-medium">Click rate</th>
                <th className="px-3 py-2 font-medium">Reply rate</th>
                <th className="px-3 py-2 font-medium">Bounce rate</th>
              </tr>
            </thead>
            <tbody>
              {perCampaign.map(({ campaign, sent, opened, clicked, leads, replied }) => (
                <tr key={campaign.id} className="border-t border-zinc-800">
                  <td className="px-3 py-2">
                    <Link href={`/campaigns/${campaign.id}`} className="text-indigo-400 hover:underline">
                      {campaign.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-zinc-400">{campaign.status}</td>
                  <td className="px-3 py-2 text-zinc-300">{sent}</td>
                  <td className="px-3 py-2 text-zinc-300">{pct(opened, sent)}</td>
                  <td className="px-3 py-2 text-zinc-300">{pct(clicked, sent)}</td>
                  <td className="px-3 py-2 text-zinc-300">{pct(replied, leads)}</td>
                  <td className="px-3 py-2 text-zinc-600">—</td>
                </tr>
              ))}
              {perCampaign.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-4 text-center text-zinc-500">
                    No campaigns yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium text-zinc-300">By mailbox</h2>
        <div className="overflow-x-auto rounded border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-900 text-xs text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">Mailbox</th>
                <th className="px-3 py-2 font-medium">Sent</th>
                <th className="px-3 py-2 font-medium">Open rate</th>
                <th className="px-3 py-2 font-medium">Click rate</th>
              </tr>
            </thead>
            <tbody>
              {mailboxes.map((m) => {
                const sent = sentMap[m.id] ?? 0;
                const opened = openedMap[m.id] ?? 0;
                const clicked = clickedMap[m.id] ?? 0;
                return (
                  <tr key={m.id} className="border-t border-zinc-800">
                    <td className="px-3 py-2 text-zinc-300">{m.email}</td>
                    <td className="px-3 py-2 text-zinc-300">{sent}</td>
                    <td className="px-3 py-2 text-zinc-300">{pct(opened, sent)}</td>
                    <td className="px-3 py-2 text-zinc-300">{pct(clicked, sent)}</td>
                  </tr>
                );
              })}
              {mailboxes.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-zinc-500">
                    No mailboxes yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
