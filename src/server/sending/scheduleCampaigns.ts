import { prisma } from "../db";
import { enqueueCampaignSend } from "../queue/queues";
import { isWithinSendWindow } from "./rampSchedule";

/**
 * Repeatable job (every ~2 minutes, see worker/index.ts): find every
 * CampaignLead whose nextSendAt is due, for ACTIVE campaigns whose current
 * hour/day is inside the configured send window, and enqueue one
 * campaign-send job each. The actual send happens in sendCampaignStep,
 * invoked by the worker — this function only decides "what's due now".
 */
export async function scheduleDueCampaignSends(now: Date = new Date()): Promise<number> {
  const dueLeads = await prisma.campaignLead.findMany({
    where: {
      nextSendAt: { lte: now },
      status: { in: ["PENDING", "IN_PROGRESS"] },
      campaign: {
        status: "ACTIVE",
        sendDays: { has: now.getUTCDay() },
        steps: { some: {} },
      },
    },
    include: { campaign: true },
    take: 500,
  });

  let enqueued = 0;
  for (const lead of dueLeads) {
    if (!isWithinSendWindow(lead.campaign, now)) continue;
    await enqueueCampaignSend(lead.id, lead.currentStepOrder);
    enqueued += 1;
  }
  return enqueued;
}
