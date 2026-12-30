import { getBoss } from "./boss";

/**
 * Queue names, centralized so the Next.js app (producers) and the standalone
 * worker process (consumers, see worker/index.ts) agree on them.
 */
export const QUEUE_NAMES = {
  // one job per CampaignLead "send the next step now". "-v2" because a queue's
  // policy is set at creation and the original was created without "exclusive".
  campaignSend: "campaign-send-v2",
  campaignScheduler: "campaign-scheduler", // repeatable: scan for leads whose nextSendAt is due
  warmupScheduler: "warmup-scheduler", // repeatable: create today's WarmupExchange rows
  warmupSend: "warmup-send", // one job per due WarmupExchange
  warmupFollowUp: "warmup-follow-up", // check landing folder, mark read, maybe reply, rescue from spam
  inboxPoll: "inbox-poll", // repeatable per mailbox: pull new inbound mail into Thread/Message
  deliverabilityTest: "deliverability-test", // run + collect a seed-panel placement test
  healthScoreRecalc: "health-score-recalc", // repeatable: recompute MailboxAccount.healthScore
} as const;

/** Creates every queue if it doesn't already exist. Safe to call repeatedly
 * (from both the web process and the worker process at boot). */
export async function ensureQueues(): Promise<void> {
  const boss = await getBoss();
  for (const name of Object.values(QUEUE_NAMES)) {
    // "exclusive" = at most one queued-or-active job per singletonKey, so the
    // 2-minute scheduler can't stack duplicate sends for the same lead.
    await boss.createQueue(name, name === QUEUE_NAMES.campaignSend ? { policy: "exclusive" } : {});
  }
}

export async function enqueueCampaignSend(campaignLeadId: string, stepOrder: number): Promise<void> {
  const boss = await getBoss();
  await boss.send(
    QUEUE_NAMES.campaignSend,
    { campaignLeadId },
    { singletonKey: `send-${campaignLeadId}-${stepOrder}`, retryLimit: 3, retryBackoff: true }
  );
}

export async function enqueueWarmupSend(exchangeId: string, delaySeconds: number): Promise<void> {
  const boss = await getBoss();
  await boss.send(QUEUE_NAMES.warmupSend, { exchangeId }, { startAfter: Math.max(0, Math.round(delaySeconds)) });
}

export async function enqueueWarmupFollowUp(exchangeId: string, delaySeconds: number): Promise<void> {
  const boss = await getBoss();
  await boss.send(
    QUEUE_NAMES.warmupFollowUp,
    { exchangeId },
    { startAfter: Math.max(0, Math.round(delaySeconds)) }
  );
}

export async function enqueueDeliverabilityTest(testId: string, delaySeconds: number): Promise<void> {
  const boss = await getBoss();
  await boss.send(
    QUEUE_NAMES.deliverabilityTest,
    { testId },
    { startAfter: Math.max(0, Math.round(delaySeconds)) }
  );
}
