import { prisma } from "@/server/db";
import { notFound } from "next/navigation";
import { CampaignDetailClient } from "./CampaignDetailClient";

export const dynamic = "force-dynamic";

export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [campaign, mailboxes] = await Promise.all([
    prisma.campaign.findUnique({
      where: { id },
      include: {
        steps: { include: { variants: true }, orderBy: { order: "asc" } },
        mailboxes: { include: { mailbox: true } },
        campaignLeads: { include: { lead: true }, take: 200, orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.mailboxAccount.findMany({ where: { status: "ACTIVE" } }),
  ]);
  if (!campaign) notFound();

  const stats = await prisma.campaignLead.groupBy({ by: ["status"], where: { campaignId: id }, _count: true });
  const totalSent = await prisma.message.count({
    where: { campaignLead: { campaignId: id }, direction: "OUTBOUND" },
  });
  const opened = await prisma.message.count({
    where: { campaignLead: { campaignId: id }, direction: "OUTBOUND", openedAt: { not: null } },
  });
  const clicked = await prisma.message.count({
    where: { campaignLead: { campaignId: id }, direction: "OUTBOUND", clickedAt: { not: null } },
  });

  return (
    <CampaignDetailClient
      campaign={campaign}
      mailboxes={mailboxes}
      stats={{ byStatus: Object.fromEntries(stats.map((s) => [s.status, s._count])), totalSent, opened, clicked }}
    />
  );
}
