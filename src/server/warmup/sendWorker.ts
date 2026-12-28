import { prisma } from "../db";
import { getMailboxConnector } from "../mailbox";
import { recordSend } from "../sending/capacity";
import { warmupFollowUpQueue } from "../queue/queues";

/**
 * Processes one due WarmupExchange: send it from -> to, then schedule the
 * follow-up job (land-folder check, mark-read, maybe-reply) after the pool's
 * configured read delay, so the recipient doesn't "open" it instantly like a
 * bot would.
 */
export async function processWarmupSend(exchangeId: string): Promise<void> {
  const exchange = await prisma.warmupExchange.findUniqueOrThrow({
    where: { id: exchangeId },
    include: { fromMailbox: true, pool: true },
  });
  if (exchange.status !== "SCHEDULED") return;

  const connector = getMailboxConnector(exchange.fromMailbox);
  try {
    const result = await connector.send({
      to: (await prisma.mailboxAccount.findUniqueOrThrow({ where: { id: exchange.toMailboxId } })).email,
      subject: exchange.subject,
      html: exchange.bodyText.replace(/\n/g, "<br/>"),
      text: exchange.bodyText,
    });
    await prisma.warmupExchange.update({
      where: { id: exchangeId },
      data: { status: "SENT", sentAt: new Date(), messageId: result.rfc822MessageId },
    });
    await recordSend(exchange.fromMailboxId, "warmup");

    const readDelayMs =
      exchange.pool.readDelayMinSec * 1000 +
      Math.random() * (exchange.pool.readDelayMaxSec - exchange.pool.readDelayMinSec) * 1000;
    await warmupFollowUpQueue.add(
      "follow-up",
      { exchangeId },
      { delay: readDelayMs, removeOnComplete: true }
    );
  } catch (err) {
    await prisma.warmupExchange.update({
      where: { id: exchangeId },
      data: { status: "FAILED", errorMessage: err instanceof Error ? err.message : String(err) },
    });
  } finally {
    await connector.close();
  }
}
