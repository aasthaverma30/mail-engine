import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const campaign = await prisma.campaign.findUnique({
    where: { id },
    include: {
      steps: { include: { variants: true }, orderBy: { order: "asc" } },
      mailboxes: { include: { mailbox: true } },
      campaignLeads: { include: { lead: true }, take: 200 },
    },
  });
  if (!campaign) return NextResponse.json({ error: "not found" }, { status: 404 });

  const stats = await prisma.campaignLead.groupBy({
    by: ["status"],
    where: { campaignId: id },
    _count: true,
  });
  const messageStats = await prisma.message.aggregate({
    where: { campaignLead: { campaignId: id }, direction: "OUTBOUND" },
    _count: { _all: true },
  });
  const opened = await prisma.message.count({
    where: { campaignLead: { campaignId: id }, direction: "OUTBOUND", openedAt: { not: null } },
  });
  const clicked = await prisma.message.count({
    where: { campaignLead: { campaignId: id }, direction: "OUTBOUND", clickedAt: { not: null } },
  });

  return NextResponse.json({
    campaign,
    stats: {
      byStatus: Object.fromEntries(stats.map((s) => [s.status, s._count])),
      totalSent: messageStats._count._all,
      opened,
      clicked,
    },
  });
}

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "COMPLETED"]).optional(),
  dailyLimit: z.number().int().positive().optional(),
  sendWindowStartHour: z.number().int().min(0).max(23).optional(),
  sendWindowEndHour: z.number().int().min(0).max(23).optional(),
  trackOpens: z.boolean().optional(),
  trackClicks: z.boolean().optional(),
  stopOnReply: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const campaign = await prisma.campaign.update({ where: { id }, data: parsed.data });

  // Activating a campaign kicks every untouched lead's nextSendAt to "now",
  // so the scheduler's next tick (every 2 min, see scheduleCampaigns.ts)
  // picks them up instead of waiting for a cron edge case.
  if (parsed.data.status === "ACTIVE") {
    await prisma.campaignLead.updateMany({
      where: { campaignId: id, status: "PENDING", nextSendAt: null },
      data: { nextSendAt: new Date() },
    });
  }

  return NextResponse.json({ campaign });
}

/** Steps, variants, mailbox links and campaign leads cascade; imported leads
 * and Message rows survive (Message.campaignLeadId is set to null). */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { count } = await prisma.campaign.deleteMany({ where: { id } });
  if (count === 0) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
