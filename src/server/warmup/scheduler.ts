import { prisma } from "../db";
import { composeWarmupEmail } from "./composer";
import { remainingCapacity } from "../sending/capacity";
import { warmupSendQueue } from "../queue/queues";

/**
 * Daily repeatable job (run once, early morning, see worker/index.ts): for
 * every warmup pool, give every member mailbox a day's worth of scheduled
 * exchanges, each paired with a different random pool member as the
 * recipient, spread across the day at randomized minute offsets.
 *
 * Capacity-aware: a mailbox mid-ramp-up gets fewer warmup emails scheduled,
 * never more than `remainingCapacity` leaves room for once real campaign
 * sends are accounted for.
 */
export async function scheduleTodaysWarmup(now: Date = new Date()): Promise<number> {
  const pools = await prisma.warmupPool.findMany({
    include: { members: { include: { mailbox: true } } },
  });

  let scheduled = 0;
  for (const pool of pools) {
    const members = pool.members.map((m) => m.mailbox).filter((m) => m.warmupEnabled);
    if (members.length < 2) continue; // need at least one other mailbox to talk to

    for (const sender of members) {
      const capacity = await remainingCapacity(sender);
      const target = Math.min(pool.dailyVolumePerMailbox, capacity);
      if (target <= 0) continue;

      const possibleRecipients = members.filter((m) => m.id !== sender.id);
      for (let i = 0; i < target; i++) {
        const recipient = possibleRecipients[Math.floor(Math.random() * possibleRecipients.length)];
        const composed = composeWarmupEmail(sender.email.split("@")[0]);
        const scheduledFor = randomTimeToday(now);

        const exchange = await prisma.warmupExchange.create({
          data: {
            poolId: pool.id,
            fromMailboxId: sender.id,
            toMailboxId: recipient.id,
            subject: composed.subject,
            bodyText: composed.bodyText,
            scheduledFor,
            status: "SCHEDULED",
          },
        });

        await warmupSendQueue.add(
          "send-warmup",
          { exchangeId: exchange.id },
          { delay: Math.max(0, scheduledFor.getTime() - now.getTime()), removeOnComplete: true }
        );
        scheduled += 1;
      }
    }
  }
  return scheduled;
}

function randomTimeToday(now: Date): Date {
  // Spread across the next ~10 business hours so sends don't cluster at
  // midnight when the scheduler happens to run.
  const offsetMs = Math.random() * 10 * 60 * 60 * 1000;
  return new Date(now.getTime() + offsetMs);
}
