import { prisma } from "../db";
import { subDays } from "date-fns";

/**
 * Rolling 14-day health score (0-100) per mailbox, from warmup signals:
 *   - spam landing rate (heaviest penalty)
 *   - reply rate (reward — replies are the strongest positive signal)
 *   - failure rate (penalty — bounces/auth errors)
 * This is deliberately simple and transparent rather than a black box, so a
 * sudden drop is traceable to a specific cause from the WarmupExchange log.
 */
export async function recalculateHealthScores(): Promise<void> {
  const mailboxes = await prisma.mailboxAccount.findMany({ select: { id: true } });
  const since = subDays(new Date(), 14);

  for (const { id: mailboxId } of mailboxes) {
    const sent = await prisma.warmupExchange.findMany({
      where: { fromMailboxId: mailboxId, sentAt: { gte: since } },
      select: { status: true, landedFolder: true },
    });
    if (sent.length === 0) continue; // not enough data yet, leave the default

    const total = sent.length;
    const spamCount = sent.filter((e) => e.landedFolder === "SPAM").length;
    const repliedCount = sent.filter((e) => e.status === "REPLIED").length;
    const failedCount = sent.filter((e) => e.status === "FAILED").length;

    let score = 100;
    score -= (spamCount / total) * 60;
    score -= (failedCount / total) * 30;
    score += (repliedCount / total) * 10;
    score = Math.max(0, Math.min(100, Math.round(score)));

    await prisma.mailboxAccount.update({ where: { id: mailboxId }, data: { healthScore: score } });
  }
}
