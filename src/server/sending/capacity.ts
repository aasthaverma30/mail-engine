import { prisma } from "../db";
import { computeTodaysCap, todayUtcMidnight } from "./rampSchedule";
import type { MailboxAccount } from "@prisma/client";

/** Total sends (warmup + campaign) this mailbox has done today. */
export async function getTodaysUsage(mailboxId: string, today = todayUtcMidnight()) {
  const row = await prisma.mailboxDailyUsage.findUnique({
    where: { mailboxId_date: { mailboxId, date: today } },
  });
  return { warmupSent: row?.warmupSent ?? 0, campaignSent: row?.campaignSent ?? 0 };
}

export async function remainingCapacity(mailbox: MailboxAccount, today = todayUtcMidnight()): Promise<number> {
  const cap = computeTodaysCap(mailbox, today);
  const usage = await getTodaysUsage(mailbox.id, today);
  return Math.max(0, cap - usage.warmupSent - usage.campaignSent);
}

export async function recordSend(
  mailboxId: string,
  kind: "warmup" | "campaign",
  today = todayUtcMidnight()
): Promise<void> {
  await prisma.mailboxDailyUsage.upsert({
    where: { mailboxId_date: { mailboxId, date: today } },
    create: {
      mailboxId,
      date: today,
      warmupSent: kind === "warmup" ? 1 : 0,
      campaignSent: kind === "campaign" ? 1 : 0,
    },
    update: {
      warmupSent: kind === "warmup" ? { increment: 1 } : undefined,
      campaignSent: kind === "campaign" ? { increment: 1 } : undefined,
    },
  });
}

/**
 * Pick which of a campaign's assigned, sending-enabled mailboxes should send
 * the next message: least-recently-used among those with remaining capacity
 * today, so volume rotates evenly instead of hammering one mailbox.
 */
export async function pickMailboxForCampaign(campaignId: string): Promise<MailboxAccount | null> {
  const assigned = await prisma.campaignMailbox.findMany({
    where: { campaignId },
    include: { mailbox: true },
  });
  const candidates = assigned
    .map((a) => a.mailbox)
    .filter((m) => m.sendingEnabled && m.status === "ACTIVE");
  if (candidates.length === 0) return null;

  const withCapacity: { mailbox: MailboxAccount; remaining: number; lastSentAt: Date }[] = [];
  for (const mailbox of candidates) {
    const remaining = await remainingCapacity(mailbox);
    if (remaining <= 0) continue;
    const last = await prisma.message.findFirst({
      where: { mailboxId: mailbox.id, direction: "OUTBOUND" },
      orderBy: { queuedAt: "desc" },
      select: { queuedAt: true },
    });
    withCapacity.push({ mailbox, remaining, lastSentAt: last?.queuedAt ?? new Date(0) });
  }
  if (withCapacity.length === 0) return null;
  withCapacity.sort((a, b) => a.lastSentAt.getTime() - b.lastSentAt.getTime());
  return withCapacity[0].mailbox;
}
