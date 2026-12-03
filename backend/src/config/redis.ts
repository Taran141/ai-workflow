import Redis from "ioredis";
import { env } from "./env";
import { logger } from "./logger";

export const createRedisClient = (url: string) => {
  const client = new Redis(url);
  // Without a listener ioredis reports every reconnect attempt as an unhandled error.
  client.on("error", (error) => logger.error("Redis connection error", error));
  return client;
};

/**
 * Shared by every server instance: Socket.IO broadcasts and rate-limit counters go through it.
 * Unset REDIS_URL (local dev, tests) means one server keeping that state in memory.
 */
export const redis = env.REDIS_URL ? createRedisClient(env.REDIS_URL) : undefined;
