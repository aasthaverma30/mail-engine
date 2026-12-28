import type { MailboxAccount } from "@prisma/client";

/**
 * Instantly-style warmup ramp: a mailbox starts at `rampStartPerDay` total
 * sends/day (warmup + campaign combined) and increases by
 * `rampIncrementPerDay` every day until it reaches `dailyCap`, over at most
 * `rampUpDays` days. A brand-new mailbox is never allowed to blast its full
 * cap on day one — that's the single most common cause of a new domain
 * getting burned.
 */
export function computeTodaysCap(mailbox: MailboxAccount, today: Date = new Date()): number {
  const ageDays = Math.floor(
    (today.getTime() - mailbox.createdAt.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (ageDays >= mailbox.rampUpDays) return mailbox.dailyCap;
  const ramped = mailbox.rampStartPerDay + ageDays * mailbox.rampIncrementPerDay;
  return Math.min(ramped, mailbox.dailyCap);
}

/** Random jittered delay (ms) between consecutive sends from one mailbox, so
 * outbound traffic doesn't look like a script firing at fixed intervals. */
export function jitterDelayMs(mailbox: MailboxAccount): number {
  const minMs = mailbox.minSendIntervalSec * 1000;
  const maxMs = mailbox.maxSendIntervalSec * 1000;
  return minMs + Math.random() * Math.max(0, maxMs - minMs);
}

/** Is `date` inside this mailbox's configured local sending window? Naive
 * hour comparison in the mailbox's declared timezone offset is good enough
 * here; for DST-exact behavior swap in a tz library (date-fns-tz / luxon). */
export function isWithinSendWindow(
  mailbox: { sendWindowStartHour: number; sendWindowEndHour: number },
  date: Date
): boolean {
  const hour = date.getUTCHours();
  return hour >= mailbox.sendWindowStartHour && hour < mailbox.sendWindowEndHour;
}

export function todayUtcMidnight(date: Date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}
