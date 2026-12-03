// Imported first by server.ts so Sentry can instrument Express, HTTP and MongoDB before they are loaded.
import * as Sentry from "@sentry/node";
import { env } from "./config/env";

export const errorTrackingEnabled = Boolean(env.SENTRY_DSN);

if (errorTrackingEnabled) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    // Errors only; performance tracing can be enabled later with a sample rate.
    tracesSampleRate: 0,
    sendDefaultPii: false
  });
}
