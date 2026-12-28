import { prisma } from "@/server/db";
import Link from "next/link";
import { LeadImportPanel } from "./LeadImportPanel";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const [leads, campaigns] = await Promise.all([
    prisma.lead.findMany({
      orderBy: { createdAt: "desc" },
      take: 500,
      include: {
        campaignLeads: {
          include: { campaign: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.campaign.findMany({
      select: { id: true, name: true, _count: { select: { campaignLeads: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="p-8 max-w-6xl">
      <h1 className="mb-1 text-xl font-semibold">Leads</h1>
      <p className="mb-6 text-sm text-zinc-400">
        Every lead you&apos;ve ever imported, across all campaigns. To add more, open a campaign and use its
        Leads tab to upload a CSV (e.g. exported from Apollo).
      </p>

      <LeadImportPanel campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))} />

      <div className="mb-8">
        <h2 className="mb-2 text-sm font-medium text-zinc-300">Lists (campaigns)</h2>
        <div className="flex flex-wrap gap-2">
          {campaigns.map((c) => (
            <Link
              key={c.id}
              href={`/campaigns/${c.id}`}
              className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-700"
            >
              {c.name} · {c._count.campaignLeads}
            </Link>
          ))}
          {campaigns.length === 0 && <p className="text-xs text-zinc-500">No campaigns yet.</p>}
        </div>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">Email</th>
            <th>Name</th>
            <th>Company</th>
            <th>Title</th>
            <th>In campaigns</th>
            <th>Added</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id} className="border-b border-zinc-900">
              <td className="py-2">{lead.email}</td>
              <td>
                {lead.firstName} {lead.lastName}
              </td>
              <td>{lead.company ?? "—"}</td>
              <td>{lead.title ?? "—"}</td>
              <td>
                <div className="flex flex-wrap gap-1">
                  {lead.campaignLeads.map((cl) => (
                    <Link
                      key={cl.id}
                      href={`/campaigns/${cl.campaign.id}`}
                      className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300 hover:bg-zinc-700"
                    >
                      {cl.campaign.name}
                    </Link>
                  ))}
                </div>
              </td>
              <td className="text-zinc-500">{lead.createdAt.toLocaleDateString()}</td>
            </tr>
          ))}
          {leads.length === 0 && (
            <tr>
              <td colSpan={6} className="py-6 text-center text-zinc-500">
                No leads imported yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {leads.length === 500 && (
        <p className="mt-4 text-xs text-zinc-500">Showing the latest 500 leads.</p>
      )}
    </div>
  );
}
