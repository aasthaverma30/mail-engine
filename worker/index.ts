/**
 * Standalone background-job process. Run with `npm run worker`, separate
 * from the Next.js app (`npm run dev` / `npm start`). Both talk to the same
 * Postgres database, which is also where pg-boss stores its own queue
 * tables — no separate Redis service to run or pay for.
 *
 * Responsibilities:
 *  - campaign-send: actually send one sequence step to one lead
 *  - campaign-scheduler (cron, every 2 min): find due sends, enqueue campaign-send jobs
 *  - warmup-scheduler (cron, daily): plan today's warmup exchanges
 *  - warmup-send: send one scheduled warmup exchange
 *  - warmup-follow-up: check landing folder, mark read, maybe reply
 *  - inbox-poll (cron per mailbox, every 5 min): pull new inbound mail into Unibox
 *  - health-score-recalc (cron, nightly): recompute mailbox health scores
 */
import "dotenv/config";
import type { Job } from "pg-boss";
import { getBoss } from "../src/server/queue/boss";
import { QUEUE_NAMES, ensureQueues } from "../src/server/queue/queues";
import { prisma } from "../src/server/db";
import { sendCampaignStep } from "../src/server/sending/sendCampaignStep";
import { scheduleDueCampaignSends } from "../src/server/sending/scheduleCampaigns";
import { scheduleTodaysWarmup } from "../src/server/warmup/scheduler";
import { processWarmupSend } from "../src/server/warmup/sendWorker";
import { processWarmupFollowUp } from "../src/server/warmup/followUpWorker";
import { recalculateHealthScores } from "../src/server/warmup/healthScore";
import { pollMailboxInbox } from "../src/server/unibox/poll";
import { checkDeliverabilityTest } from "../src/server/deliverability/runTest";

function log(workerName: string, msg: string) {
  console.log(`[${new Date().toISOString()}] [${workerName}] ${msg}`);
}

async function main() {
  const boss = await getBoss();
  await ensureQueues();

  // --- one-job-at-a-time workers -------------------------------------------

  await boss.work(
    QUEUE_NAMES.campaignSend,
    { localConcurrency: 5 },
    async (jobs: Job<{ campaignLeadId: string }>[]) => {
      for (const job of jobs) {
        try {
          await sendCampaignStep(job.data.campaignLeadId);
        } catch (err) {
          log("campaign-send", `job ${job.id} failed: ${err instanceof Error ? err.message : err}`);
          throw err;
        }
      }
    }
  );

  await boss.work(
    QUEUE_NAMES.warmupSend,
    { localConcurrency: 10 },
    async (jobs: Job<{ exchangeId: string }>[]) => {
      for (const job of jobs) {
        try {
          await processWarmupSend(job.data.exchangeId);
        } catch (err) {
          log("warmup-send", `job ${job.id} failed: ${err instanceof Error ? err.message : err}`);
          throw err;
        }
      }
    }
  );

  await boss.work(
    QUEUE_NAMES.warmupFollowUp,
    { localConcurrency: 10 },
    async (jobs: Job<{ exchangeId: string }>[]) => {
      for (const job of jobs) {
        try {
          await processWarmupFollowUp(job.data.exchangeId);
        } catch (err) {
          log("warmup-follow-up", `job ${job.id} failed: ${err instanceof Error ? err.message : err}`);
          throw err;
        }
      }
    }
  );

  await boss.work(
    QUEUE_NAMES.inboxPoll,
    { localConcurrency: 5 },
    async (jobs: Job<{ mailboxId: string }>[]) => {
      for (const job of jobs) {
        const count = await pollMailboxInbox(job.data.mailboxId);
        if (count > 0) log("inbox-poll", `mailbox ${job.data.mailboxId}: imported ${count} message(s)`);
      }
    }
  );

  await boss.work(
    QUEUE_NAMES.deliverabilityTest,
    { localConcurrency: 3 },
    async (jobs: Job<{ testId: string }>[]) => {
      for (const job of jobs) {
        try {
          await checkDeliverabilityTest(job.data.testId);
        } catch (err) {
          log("deliverability-test", `job ${job.id} failed: ${err instanceof Error ? err.message : err}`);
          throw err;
        }
      }
    }
  );

  // --- cron-driven schedulers ----------------------------------------------

  await boss.work(QUEUE_NAMES.campaignScheduler, async () => {
    const count = await scheduleDueCampaignSends();
    if (count > 0) log("campaign-scheduler", `enqueued ${count} due send(s)`);
  });

  await boss.work(QUEUE_NAMES.warmupScheduler, async () => {
    const count = await scheduleTodaysWarmup();
    log("warmup-scheduler", `scheduled ${count} warmup exchange(s) for today`);
  });

  await boss.work(QUEUE_NAMES.healthScoreRecalc, async () => {
    await recalculateHealthScores();
    log("health-score-recalc", "done");
  });

  // --- register cron schedules + one inbox-poll schedule per mailbox -------

  await registerSchedulesWithRetry(boss);

  log("bootstrap", "worker process started");
}

async function registerSchedules(boss: Awaited<ReturnType<typeof getBoss>>) {
  await boss.schedule(QUEUE_NAMES.campaignScheduler, "*/2 * * * *", {}, { tz: "UTC" });
  await boss.schedule(QUEUE_NAMES.warmupScheduler, "0 6 * * *", {}, { tz: "UTC" });
  await boss.schedule(QUEUE_NAMES.healthScoreRecalc, "30 2 * * *", {}, { tz: "UTC" });

  // One cron schedule per ACTIVE mailbox, every 5 minutes, keyed by mailbox id
  // so each mailbox's poll is independent. Mailboxes added later won't get
  // picked up until the worker restarts — fine for an internal tool.
  const mailboxes = await prisma.mailboxAccount.findMany({ where: { status: "ACTIVE" } });
  for (const mailbox of mailboxes) {
    await boss.schedule(
      QUEUE_NAMES.inboxPoll,
      "*/5 * * * *",
      { mailboxId: mailbox.id },
      { tz: "UTC", key: `inbox-poll-${mailbox.id}` }
    );
  }
  log("bootstrap", `registered schedules; polling ${mailboxes.length} active mailbox(es)`);
}

// Retries registration with backoff instead of exiting the process. A brief
// Postgres hiccup used to crash the whole worker, which under a process
// supervisor restarts instantly — a tight crash loop. Spacing retries out
// gives a transient condition room to clear.
async function registerSchedulesWithRetry(boss: Awaited<ReturnType<typeof getBoss>>) {
  let attempt = 0;
  for (;;) {
    try {
      await registerSchedules(boss);
      return;
    } catch (err) {
      attempt += 1;
      const delayMs = Math.min(30_000 * 2 ** (attempt - 1), 30 * 60 * 1000); // 30s, 60s, 120s, ... capped at 30min
      console.error(
        `Failed to register schedules (attempt ${attempt}), retrying in ${Math.round(delayMs / 1000)}s:`,
        err
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

main().catch((err) => {
  console.error("worker failed to start:", err);
  process.exit(1);
});
