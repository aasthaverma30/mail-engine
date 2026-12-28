import IORedis from "ioredis";
import { getEnv } from "../env";

let connection: IORedis | null = null;

/** Shared ioredis connection for every BullMQ Queue/Worker. BullMQ requires
 * maxRetriesPerRequest: null on the connection it's handed. */
export function getRedisConnection(): IORedis {
  if (connection) return connection;
  connection = new IORedis(getEnv().REDIS_URL, {
    maxRetriesPerRequest: null,
    // Connect on first actual command, not at module-import time — several
    // Next.js route files import the queues at build/analysis time, and we
    // don't want a build to require a live Redis connection.
    lazyConnect: true,
  });
  return connection;
}
