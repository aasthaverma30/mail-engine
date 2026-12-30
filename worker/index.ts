/**
 * Standalone background-job process. Run with `npm run worker`, separate
 * from the Next.js app (`npm run dev` / `npm start`). Both talk to the same
 * Postgres + Redis, so you can scale the worker independently of the web app.
 *
 * Responsibilities:
 *  - campaign-send: actually send one sequence step to one lead
 *  - campaign-scheduler (repeatable): find due sends, enqueue campaign-send jobs
 *  - warmup-scheduler (repeatable, daily): plan today's warmup exchanges
 *  - warmup-send: send one scheduled warmup exchange
 *  - warmup-follow-up: check landing folder, mark read, maybe reply
 *  - inbox-poll (repeatable, per mailbox): pull new inbound mail into Unibox
 *  - health-score-recalc (repeatable): recompute mailbox health scores
 */
import "dotenv/config";
import { Worker, type Job } from "bullmq";
import { getRedisConnection } from "../src/server/queue/connection";
import { QUEUE_NAMES } from "../src/server/queue/queues";
import { prisma } from "../src/server/db";
import { sendCampaignStep } from "../src/server/sending/sendCampaignStep";
import { scheduleDueCampaignSends } from "../src/server/sending/scheduleCampaigns";
import { scheduleTodaysWarmup } from "../src/server/warmup/scheduler";
import { processWarmupSend } from "../src/server/warmup/sendWorker";
import { processWarmupFollowUp } from "../src/server/warmup/followUpWorker";
import { recalculateHealthScores } from "../src/server/warmup/healthScore";
import { pollMailboxInbox } from "../src/server/unibox/poll";
import { checkDeliverabilityTest } from "../src/server/deliverability/runTest";

const connection = getRedisConnection();

function log(workerName: string, msg: string) {
  console.log(`[${new Date().toISOString()}] [${workerName}] ${msg}`);
}

// --- Redis quota circuit breaker --------------------------------------------
//
// On a request-capped free Redis plan, once the cap is hit every BullMQ
// Worker's internal poll loop fails and immediately retries — which on its
// own generates enough requests to keep the cap maxed out forever, even past
// a daily reset. Pausing every worker for a backoff window on the first such
// error (instead of letting each one free-spin) gives the quota room to
// actually recover.
const allWorkers: Worker[] = [];
let quotaBackoffMs = 60_000;
const MAX_QUOTA_BACKOFF_MS = 30 * 60 * 1000;
let quotaPauseActive = false;

function isQuotaError(err: unknown): boolean {
  // Once Upstash starts rejecting requests over the daily cap, it also starts
  // dropping the underlying connection, so "Connection is closed" errors
  // follow right behind the explicit "max requests limit exceeded" ones -
  // both need to trip the breaker, or only half the flood gets stopped.
  return err instanceof Error && /max requests limit exceeded|connection is closed/i.test(err.message);
}

function pauseAllForQuota() {
  if (quotaPauseActive) return;
  quotaPauseActive = true;
  const waitMs = quotaBackoffMs;
  log("circuit-breaker", `Redis request quota exceeded; pausing all workers for ${Math.round(waitMs / 1000)}s`);
  for (const worker of allWorkers) void worker.pause();
  setTimeout(() => {
    log("circuit-breaker", "resuming workers");
    for (const worker of allWorkers) worker.resume();
    quotaBackoffMs = Math.min(quotaBackoffMs * 2, MAX_QUOTA_BACKOFF_MS);
    quotaPauseActive = false;
  }, waitMs);
}

// Belt-and-suspenders: some of these errors surface from BullMQ's internal
// blocking-connection script calls as unhandled promise rejections, or on
// the shared connection's own "error" event, rather than a "error" event on
// the Worker that issued them — catch it in every place it can appear.
process.on("unhandledRejection", (reason) => {
  if (isQuotaError(reason)) pauseAllForQuota();
});
connection.on("error", (err) => {
  if (isQuotaError(err)) pauseAllForQuota();
});

function withQuotaBreaker(worker: Worker): Worker {
  allWorkers.push(worker);
  worker.on("error", (err) => {
    if (isQuotaError(err)) pauseAllForQuota();
  });
  return worker;
}

// --- one-job-at-a-time workers -------------------------------------------

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.campaignSend,
    async (job: Job<{ campaignLeadId: string }>) => {
      await sendCampaignStep(job.data.campaignLeadId);
    },
    { connection, concurrency: 5 }
  )
).on("failed", (job, err) => log("campaign-send", `job ${job?.id} failed: ${err.message}`));

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.warmupSend,
    async (job: Job<{ exchangeId: string }>) => {
      await processWarmupSend(job.data.exchangeId);
    },
    { connection, concurrency: 10 }
  )
).on("failed", (job, err) => log("warmup-send", `job ${job?.id} failed: ${err.message}`));

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.warmupFollowUp,
    async (job: Job<{ exchangeId: string }>) => {
      await processWarmupFollowUp(job.data.exchangeId);
    },
    {
      connection,
      concurrency: 10,
      // IMAP/Graph indexing can lag a few minutes behind send; retry with backoff.
    }
  )
).on("failed", (job, err) => log("warmup-follow-up", `job ${job?.id} failed: ${err.message}`));

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.inboxPoll,
    async (job: Job<{ mailboxId: string }>) => {
      const count = await pollMailboxInbox(job.data.mailboxId);
      if (count > 0) log("inbox-poll", `mailbox ${job.data.mailboxId}: imported ${count} message(s)`);
    },
    { connection, concurrency: 5 }
  )
).on("failed", (job, err) => log("inbox-poll", `job ${job?.id} failed: ${err.message}`));

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.deliverabilityTest,
    async (job: Job<{ testId: string }>) => {
      await checkDeliverabilityTest(job.data.testId);
    },
    { connection, concurrency: 3 }
  )
).on("failed", (job, err) => log("deliverability-test", `job ${job?.id} failed: ${err.message}`));

// --- repeatable schedulers --------------------------------------------------

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.campaignScheduler,
    async () => {
      const count = await scheduleDueCampaignSends();
      if (count > 0) log("campaign-scheduler", `enqueued ${count} due send(s)`);
    },
    { connection }
  )
);

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.warmupScheduler,
    async () => {
      const count = await scheduleTodaysWarmup();
      log("warmup-scheduler", `scheduled ${count} warmup exchange(s) for today`);
    },
    { connection }
  )
);

withQuotaBreaker(
  new Worker(
    QUEUE_NAMES.healthScoreRecalc,
    async () => {
      await recalculateHealthScores();
      log("health-score-recalc", "done");
    },
    { connection }
  )
);

// --- bootstrap repeatable job schedules + one inbox-poll trigger per mailbox ---

async function registerRepeatableJobs() {
  const { campaignSchedulerQueue, warmupSchedulerQueue, healthScoreRecalcQueue, inboxPollQueue } =
    await import("../src/server/queue/queues");

  await campaignSchedulerQueue.upsertJobScheduler("campaign-scheduler-tick", { every: 2 * 60 * 1000 }, { name: "tick" });
  await warmupSchedulerQueue.upsertJobScheduler("warmup-scheduler-daily", { pattern: "0 6 * * *" }, { name: "daily" }); // 06:00 UTC
  await healthScoreRecalcQueue.upsertJobScheduler(
    "health-score-recalc-nightly",
    { pattern: "30 2 * * *" },
    { name: "nightly" }
  );

  // One repeatable inbox-poll job per ACTIVE mailbox, every 5 minutes. Mailboxes
  // added later won't get picked up until the worker restarts — fine for an
  // internal tool; swap for a dynamic re-scan loop if that becomes annoying.
  const mailboxes = await prisma.mailboxAccount.findMany({ where: { status: "ACTIVE" } });
  for (const mailbox of mailboxes) {
    await inboxPollQueue.upsertJobScheduler(
      `inbox-poll-${mailbox.id}`,
      { every: 5 * 60 * 1000 },
      { name: "poll", data: { mailboxId: mailbox.id } }
    );
  }
  log("bootstrap", `registered repeatable jobs; polling ${mailboxes.length} active mailbox(es)`);
}

// Retries registration with backoff instead of exiting the process. A Redis
// hiccup (rate limit, brief network blip) used to crash the whole worker,
// which under `tsx watch`/a process supervisor restarts instantly — a tight
// crash loop that re-attempts (and re-fails) every registration call on every
// restart, which is itself enough to keep something like a request-rate cap
// permanently maxed out. Spacing retries out gives a transient condition room
// to clear, and keeps a sustained outage from burning unbounded requests.
async function registerRepeatableJobsWithRetry() {
  let attempt = 0;
  for (;;) {
    try {
      await registerRepeatableJobs();
      return;
    } catch (err) {
      attempt += 1;
      const delayMs = Math.min(30_000 * 2 ** (attempt - 1), 30 * 60 * 1000); // 30s, 60s, 120s, ... capped at 30min
      console.error(
        `Failed to register repeatable jobs (attempt ${attempt}), retrying in ${Math.round(delayMs / 1000)}s:`,
        err
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

registerRepeatableJobsWithRetry();

log("bootstrap", "worker process started");
