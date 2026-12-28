import { Queue } from "bullmq";
import { getRedisConnection } from "./connection";

/**
 * Queue names, centralized so the Next.js app (producers) and the standalone
 * worker process (consumers, see worker/index.ts) agree on them.
 */
export const QUEUE_NAMES = {
  campaignSend: "campaign-send", // one job per CampaignLead "send the next step now"
  campaignScheduler: "campaign-scheduler", // repeatable: scan for leads whose nextSendAt is due
  warmupScheduler: "warmup-scheduler", // repeatable: create today's WarmupExchange rows
  warmupSend: "warmup-send", // one job per due WarmupExchange
  warmupFollowUp: "warmup-follow-up", // check landing folder, mark read, maybe reply, rescue from spam
  inboxPoll: "inbox-poll", // repeatable per mailbox: pull new inbound mail into Thread/Message
  deliverabilityTest: "deliverability-test", // run + collect a seed-panel placement test
  healthScoreRecalc: "health-score-recalc", // repeatable: recompute MailboxAccount.healthScore
} as const;

function queue(name: string) {
  return new Queue(name, { connection: getRedisConnection() });
}

export const campaignSendQueue = queue(QUEUE_NAMES.campaignSend);
export const campaignSchedulerQueue = queue(QUEUE_NAMES.campaignScheduler);
export const warmupSchedulerQueue = queue(QUEUE_NAMES.warmupScheduler);
export const warmupSendQueue = queue(QUEUE_NAMES.warmupSend);
export const warmupFollowUpQueue = queue(QUEUE_NAMES.warmupFollowUp);
export const inboxPollQueue = queue(QUEUE_NAMES.inboxPoll);
export const deliverabilityTestQueue = queue(QUEUE_NAMES.deliverabilityTest);
export const healthScoreRecalcQueue = queue(QUEUE_NAMES.healthScoreRecalc);
