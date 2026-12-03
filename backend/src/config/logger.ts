import pino from "pino";
import { env } from "./env";

const nodeEnv = env.NODE_ENV;

/**
 * Structured JSON logs (one object per line) for production log pipelines; human-readable output in development.
 * Tests only print errors so their output stays readable.
 */
export const baseLogger = pino({
  level: env.LOG_LEVEL ?? (nodeEnv === "test" ? "error" : "info"),
  base: { service: "ai-workflow-backend" },
  redact: {
    paths: ["req.headers.authorization", "req.headers.cookie", "res.headers['set-cookie']", "*.password", "*.token"],
    censor: "[redacted]"
  },
  ...(nodeEnv === "development"
    ? { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname,service" } } }
    : {})
});

const withMeta = (meta: unknown) => {
  if (meta === undefined) return undefined;
  // `err` is serialized by pino with message and stack.
  return meta instanceof Error ? { err: meta } : { meta };
};

export const logger = {
  info: (message: string, meta?: unknown) => baseLogger.info(withMeta(meta), message),
  warn: (message: string, meta?: unknown) => baseLogger.warn(withMeta(meta), message),
  error: (message: string, meta?: unknown) => baseLogger.error(withMeta(meta), message)
};
