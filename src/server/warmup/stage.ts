export interface WarmupStage {
  label: "Not started" | "Paused" | "Warming up" | "Needs attention" | "Warmed up";
  daysElapsed: number;
  daysTarget: number;
  color: "zinc" | "amber" | "green" | "red";
}

/** Instantly-style warmup status: how many days a mailbox has been in its pool
 * versus the ramp-up target, combined with its current health score. */
export function computeWarmupStage(
  mailbox: { warmupEnabled: boolean; healthScore: number; rampUpDays: number },
  joinedAt: Date | null
): WarmupStage {
  const daysTarget = mailbox.rampUpDays || 28;
  if (!joinedAt) return { label: "Not started", daysElapsed: 0, daysTarget, color: "zinc" };

  const daysElapsed = Math.max(0, Math.floor((Date.now() - joinedAt.getTime()) / 86_400_000));

  if (!mailbox.warmupEnabled) return { label: "Paused", daysElapsed, daysTarget, color: "amber" };
  if (mailbox.healthScore < 50) return { label: "Needs attention", daysElapsed, daysTarget, color: "red" };
  if (daysElapsed >= daysTarget && mailbox.healthScore >= 90) {
    return { label: "Warmed up", daysElapsed, daysTarget, color: "green" };
  }
  return { label: "Warming up", daysElapsed, daysTarget, color: "amber" };
}
