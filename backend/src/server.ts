// Must stay the first import so error tracking can instrument the modules loaded below.
import "./instrument";
import http from "http";
import mongoose from "mongoose";
import { createApp } from "./app";
import { connectDatabase } from "./config/database";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { redis } from "./config/redis";
import { registerEventHandlers } from "./events/registerHandlers";
import { eventBus } from "./services/eventBus.service";
import { createSocketServer } from "./socket";
import { flushErrorTracking, reportError } from "./utils/errorTracking";
import { lifecycle } from "./utils/lifecycle";

const SHUTDOWN_TIMEOUT_MS = 10_000;

const bootstrap = async () => {
  await connectDatabase();
  registerEventHandlers();

  const app = createApp();
  const server = http.createServer(app);
  const io = createSocketServer(server);

  const startedAt = new Date();
  server.listen(env.PORT, () => {
    logger.info(`Backend listening on port ${env.PORT}`);
    // Finish events that were interrupted by a previous crash or restart.
    eventBus.recoverPending(startedAt).catch((error) => logger.error("Failed to replay pending events", error));
  });

  /**
   * Graceful shutdown (docker stop / Ctrl+C): report "not ready", stop accepting connections, let in-flight
   * requests and event handlers finish, then close the database. Forced exit if it takes too long.
   */
  const shutdown = async (signal: string) => {
    if (lifecycle.shuttingDown) return;
    lifecycle.shuttingDown = true;
    logger.info(`${signal} received, shutting down`);
    setTimeout(() => {
      logger.error(`Shutdown took longer than ${SHUTDOWN_TIMEOUT_MS}ms, forcing exit`);
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    try {
      // Closes all sockets and the HTTP server; resolves once in-flight requests have completed.
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await eventBus.drain(5_000);
      await mongoose.disconnect();
      await redis?.quit();
      await flushErrorTracking();
      logger.info("Shutdown complete");
      process.exit(0);
    } catch (error) {
      logger.error("Error during shutdown", error);
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
};

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", reason);
  reportError(reason);
});

process.on("uncaughtException", (error) => {
  // The process may be in an inconsistent state: report, then exit and let the orchestrator restart it.
  logger.error("Uncaught exception", error);
  reportError(error);
  void flushErrorTracking().finally(() => process.exit(1));
});

bootstrap().catch((error) => {
  logger.error("Failed to start server", error);
  process.exit(1);
});
