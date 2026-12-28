import { prisma } from "../db";
import { getMailboxConnector } from "../mailbox";
import { subHours } from "date-fns";
import type { FetchedMessage } from "../mailbox";

/**
 * Pulls new inbound mail for one real (non-warmup-only) mailbox into the
 * Thread/Message tables that back the Unibox UI, and — when an inbound
 * message is a reply to one of our own campaign sends — flips that
 * CampaignLead to REPLIED, which the sequence runner checks before sending
 * the next step (see StepCondition.NO_REPLY_YET in sendCampaignStep.ts).
 *
 * Called on a per-mailbox repeatable schedule (worker/index.ts). Classifies
 * each inbound message into one of the Unibox's three lists: "replies" (a
 * reply to something we sent), "unknown_senders" (cold inbound, no match),
 * or left alone if it's something we already have a thread for.
 */
export async function pollMailboxInbox(mailboxId: string): Promise<number> {
  const mailbox = await prisma.mailboxAccount.findUniqueOrThrow({ where: { id: mailboxId } });
  if (mailbox.status !== "ACTIVE") return 0;

  const connector = getMailboxConnector(mailbox);
  let imported = 0;
  try {
    const since = subHours(new Date(), 6); // overlapping window; de-duped by rfc822MessageId below
    const messages = await connector.fetchRecent(since);

    for (const msg of messages) {
      if (msg.folder === "spam") continue; // real inbound spam isn't a reply worth surfacing
      await importInboundMessage(mailbox.id, msg);
      imported += 1;
    }
  } finally {
    await connector.close();
  }
  return imported;
}

async function importInboundMessage(mailboxId: string, msg: FetchedMessage): Promise<void> {
  const existing = await prisma.message.findFirst({ where: { rfc822MessageId: msg.rfc822MessageId } });
  if (existing) return; // already imported

  let folder: "replies" | "unknown_senders" = "unknown_senders";
  let matchedCampaignLeadId: string | null = null;

  if (msg.inReplyTo) {
    const originalSent = await prisma.message.findFirst({
      where: { rfc822MessageId: msg.inReplyTo, direction: "OUTBOUND" },
    });
    if (originalSent) {
      folder = "replies";
      matchedCampaignLeadId = originalSent.campaignLeadId;
      if (matchedCampaignLeadId) {
        await prisma.campaignLead.update({
          where: { id: matchedCampaignLeadId },
          data: { status: "REPLIED", nextSendAt: null },
        });
      }
    }
  }

  const existingThread = await prisma.thread.findFirst({
    where: { mailboxId, participantEmail: msg.from, subject: baseSubject(msg.subject) },
  });
  const thread = existingThread
    ? await prisma.thread.update({
        where: { id: existingThread.id },
        data: { lastMessageAt: msg.date, folder },
      })
    : await prisma.thread.create({
        data: {
          mailboxId,
          subject: baseSubject(msg.subject),
          participantEmail: msg.from,
          lastMessageAt: msg.date,
          folder,
        },
      });

  await prisma.message.create({
    data: {
      threadId: thread.id,
      mailboxId,
      campaignLeadId: matchedCampaignLeadId,
      direction: "INBOUND",
      status: "DELIVERED",
      rfc822MessageId: msg.rfc822MessageId,
      inReplyTo: msg.inReplyTo,
      fromEmail: msg.from,
      toEmail: msg.to,
      subject: msg.subject,
      bodyHtml: msg.html ?? `<pre>${escapeHtml(msg.text ?? "")}</pre>`,
      bodyText: msg.text,
      sentAt: msg.date,
      deliveredAt: msg.date,
    },
  });
}

function baseSubject(subject: string): string {
  return subject.replace(/^(re|fwd):\s*/i, "").trim();
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
