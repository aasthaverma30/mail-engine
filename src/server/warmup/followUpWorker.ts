import { prisma } from "../db";
import { getMailboxConnector } from "../mailbox";
import { composeWarmupReply } from "./composer";
import { recordSend } from "../sending/capacity";

/**
 * Processes one sent WarmupExchange some time after it landed: connects to
 * the RECIPIENT mailbox, finds the message by Message-ID to see which folder
 * it landed in, rescues it from spam if needed, marks it read (simulating a
 * human opening it), and — with the pool's configured probability — sends a
 * short reply back, which is the single strongest positive signal a mailbox
 * provider uses to build sender reputation.
 */
export async function processWarmupFollowUp(exchangeId: string): Promise<void> {
  const exchange = await prisma.warmupExchange.findUniqueOrThrow({
    where: { id: exchangeId },
    include: { toMailbox: true, pool: true },
  });
  if (exchange.status !== "SENT" || !exchange.messageId) return;

  const connector = getMailboxConnector(exchange.toMailbox);
  try {
    const found = await connector.findByMessageId(exchange.messageId);
    if (!found) {
      // Not visible yet (provider indexing lag) — caller's retry/backoff is
      // handled by BullMQ attempts config in the worker registration.
      throw new Error("warmup message not yet visible via IMAP/API");
    }

    let landedFolder: "INBOX" | "SPAM" | "OTHER" | "UNKNOWN" = "UNKNOWN";
    if (found.folder === "inbox") landedFolder = "INBOX";
    else if (found.folder === "spam") landedFolder = "SPAM";
    else if (found.folder === "other") landedFolder = "OTHER";

    let rescuedAt: Date | null = null;
    let currentUid = found.uid;
    if (found.folder === "spam") {
      // A move can assign a new uid in the destination mailbox — use it for
      // every call after this point, not the pre-move uid.
      currentUid = await connector.moveToInbox(found.uid);
      rescuedAt = new Date();
    }

    await connector.markRead(currentUid);

    let repliedAt: Date | null = null;
    if (Math.random() < exchange.pool.replyProbability) {
      const reply = composeWarmupReply(exchange.toMailbox.email.split("@")[0]);
      await connector.reply(found, reply.bodyHtml, reply.bodyText);
      await recordSend(exchange.toMailboxId, "warmup");
      repliedAt = new Date();
    }

    await prisma.warmupExchange.update({
      where: { id: exchangeId },
      data: {
        status: repliedAt ? "REPLIED" : rescuedAt ? "RESCUED" : "OPENED",
        landedFolder,
        openedAt: new Date(),
        rescuedAt,
        repliedAt,
      },
    });
  } finally {
    await connector.close();
  }
}
