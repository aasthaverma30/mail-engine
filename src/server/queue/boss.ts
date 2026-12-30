import { PgBoss } from "pg-boss";
import { getEnv } from "../env";

let boss: PgBoss | null = null;
let startPromise: Promise<PgBoss> | null = null;

/** Shared pg-boss instance, backed by the same Postgres database as everything
 * else (no separate Redis service, no command-count quota). Lazily started on
 * first use and cached so every queue/worker module shares one connection
 * pool and one started instance. */
export function getBoss(): Promise<PgBoss> {
  if (startPromise) return startPromise;
  boss = new PgBoss({ connectionString: getEnv().DATABASE_URL });
  boss.on("error", (err) => console.error("[pg-boss]", err));
  startPromise = boss.start().then(() => boss as PgBoss);
  return startPromise;
}
