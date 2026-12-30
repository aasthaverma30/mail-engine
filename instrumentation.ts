/**
 * Runs once when a new server instance boots. Used to start the background
 * job workers (worker/index.ts) inside this same process instead of paying
 * for a separate Render service — opt-in via RUN_WORKER_IN_WEB_PROCESS so
 * local `next dev` and any future dedicated worker deploy don't double-run it.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.RUN_WORKER_IN_WEB_PROCESS !== "true") return;
  await import("./worker/index");
}
