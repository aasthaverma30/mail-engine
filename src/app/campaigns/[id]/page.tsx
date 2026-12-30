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

  // Per-step send/open/click counts, so "how many leads got email 2" etc. is
  // visible without cross-referencing step order against raw Message rows.
  const perStepMessages = await prisma.message.groupBy({
    by: ["variantId"],
    where: { campaignLead: { campaignId: id }, direction: "OUTBOUND", variantId: { not: null } },
    _count: true,
  });
  const openedByVariant = await prisma.message.groupBy({
    by: ["variantId"],
    where: {
      campaignLead: { campaignId: id },
      direction: "OUTBOUND",
      variantId: { not: null },
      openedAt: { not: null },
    },
    _count: true,
  });
  const openedMap = Object.fromEntries(openedByVariant.map((o) => [o.variantId, o._count]));
  const variantToStep = new Map(campaign.steps.flatMap((s) => s.variants.map((v) => [v.id, s])));
  const perStep = campaign.steps
    .map((step) => {
      const sent = perStepMessages
        .filter((m) => variantToStep.get(m.variantId!) === step)
        .reduce((sum, m) => sum + m._count, 0);
      const stepOpened = perStepMessages
        .filter((m) => variantToStep.get(m.variantId!) === step)
        .reduce((sum, m) => sum + (openedMap[m.variantId!] ?? 0), 0);
      return { order: step.order, waitDays: step.waitDays, sent, opened: stepOpened };
    })
    .sort((a, b) => a.order - b.order);

  return (
    <CampaignDetailClient
      campaign={campaign}
      mailboxes={mailboxes}
      stats={{
        byStatus: Object.fromEntries(stats.map((s) => [s.status, s._count])),
        totalSent,
        opened,
        clicked,
        perStep,
      }}
    />
  );
}
