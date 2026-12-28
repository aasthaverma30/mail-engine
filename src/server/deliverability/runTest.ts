import { prisma } from "../db";
import { getMailboxConnector, getSeedConnector } from "../mailbox";

const SPAM_TRIGGER_WORDS = [
  "free",
  "guarantee",
  "act now",
  "limited time",
  "click here",
  "100% free",
  "risk-free",
  "no cost",
  "winner",
  "cash bonus",
  "urgent",
];

function findSpamTriggerWords(subject: string, bodyText: string): string[] {
  const haystack = `${subject} ${bodyText}`.toLowerCase();
  return SPAM_TRIGGER_WORDS.filter((word) => haystack.includes(word));
}

/**
 * Starts a deliverability test: sends one probe email from `mailboxId` to
 * every active seed inbox, and records a pending result row per seed. The
 * actual "where did it land" check happens later (checkDeliverabilityTest),
 * once the seed providers have had time to file it into inbox/spam —
 * checking instantly would just see "not found yet" for everything.
 */
export async function startDeliverabilityTest(
  mailboxId: string,
  subject: string,
  bodyText: string
): Promise<string> {
  const mailbox = await prisma.mailboxAccount.findUniqueOrThrow({ where: { id: mailboxId } });
  const seeds = await prisma.seedInbox.findMany({ where: { active: true } });
  if (seeds.length === 0) {
    throw new Error(
      "No active seed inboxes configured. Add at least one per provider you care about (Gmail, Outlook, Yahoo, etc) via POST /api/deliverability/seeds."
    );
  }

  const test = await prisma.deliverabilityTest.create({
    data: {
      mailboxId,
      subject,
      bodyText,
      status: "RUNNING",
      results: { create: seeds.map((seed) => ({ seedId: seed.id })) },
    },
  });

  const connector = getMailboxConnector(mailbox);
  try {
    for (const seed of seeds) {
      await connector.send({ to: seed.email, subject, html: bodyText.replace(/\n/g, "<br/>"), text: bodyText });
    }
  } finally {
    await connector.close();
  }

  return test.id;
}

/**
 * Checks every pending result of a test by logging into each seed inbox and
 * searching for the probe (by subject + recent date, since we don't capture
 * a Message-ID per-seed from a single multi-recipient-less loop send).
 * Call this a few minutes after startDeliverabilityTest — the worker wires
 * it to a delayed job (see QUEUE_NAMES.deliverabilityTest).
 */
export async function checkDeliverabilityTest(testId: string): Promise<void> {
  const test = await prisma.deliverabilityTest.findUniqueOrThrow({
    where: { id: testId },
    include: { results: { include: { seed: true } } },
  });

  let inboxCount = 0;
  let spamCount = 0;
  let otherCount = 0;

  for (const result of test.results) {
    if (result.checkedAt) continue;
    const connector = getSeedConnector(result.seed);

    try {
      const since = new Date(test.createdAt.getTime() - 60_000);
      const found = (await connector.fetchRecent(since)).find((m) => m.subject === test.subject);
      const folder = found?.folder ?? "unknown";
      if (folder === "inbox") inboxCount += 1;
      else if (folder === "spam") spamCount += 1;
      else otherCount += 1;

      await prisma.deliverabilityResult.update({
        where: { id: result.id },
        data: {
          landedFolder: folder === "inbox" ? "INBOX" : folder === "spam" ? "SPAM" : "OTHER",
          spamTriggerWords: findSpamTriggerWords(test.subject, test.bodyText),
          checkedAt: new Date(),
        },
      });
    } finally {
      await connector.close();
    }
  }

  await prisma.deliverabilityTest.update({
    where: { id: testId },
    data: { status: "COMPLETED", completedAt: new Date(), inboxCount, spamCount, otherCount },
  });
}
