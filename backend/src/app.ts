import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import routes from "./routes";
import { env } from "./config/env";
import { apiDocsRouter } from "./docs/openapi";
import { errorHandler } from "./middleware/error.middleware";
import { apiRateLimiter } from "./middleware/rateLimiter.middleware";
import { requestLogger } from "./middleware/requestLogger.middleware";
import healthRoutes from "./routes/health.routes";

export const createApp = () => {
  const app = express();

  app.set("trust proxy", env.TRUST_PROXY);
  // First, so every response (errors included) carries a request id.
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  // Health checks and docs are mounted before the rate limiter so frequent probes never use up a client's quota.
  app.use("/api/health", healthRoutes);
  app.use("/api/docs", apiDocsRouter());
  app.use(apiRateLimiter);
  app.use("/api", routes);
  app.use(errorHandler);

  return app;
};
