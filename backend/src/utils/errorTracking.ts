import * as Sentry from "@sentry/node";
import { env } from "../config/env";

/** Reports an unexpected (5xx) error to Sentry when it is configured; a no-op otherwise. */
export const reportError = (error: unknown, context: { requestId?: string; userId?: string } = {}) => {
  if (!env.SENTRY_DSN) return;
  Sentry.withScope((scope) => {
    if (context.requestId) scope.setTag("request_id", context.requestId);
    if (context.userId) scope.setUser({ id: context.userId });
    Sentry.captureException(error);
  });
};

export const flushErrorTracking = async (timeoutMs = 2000) => {
  if (env.SENTRY_DSN) await Sentry.flush(timeoutMs);
};
