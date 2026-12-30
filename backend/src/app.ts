import cookieParser from "cookie-parser";
import path from "path";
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
  // Video calls run in a Daily iframe on the Meetings page.
  app.use(helmet({ contentSecurityPolicy: { directives: { "frame-src": ["'self'", "https://*.daily.co"] } } }));
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  // Health checks, docs and the app's own files come before the rate limiter, so they never use up a client's quota.
  app.use("/api/health", healthRoutes);
  app.use("/api/docs", apiDocsRouter());
  if (env.STATIC_DIR) {
    const staticDir = path.resolve(env.STATIC_DIR);
    app.use(express.static(staticDir));
    // Angular routes such as /workflows/123 exist only in the browser: any other non-API GET gets the app shell.
    app.get(/^(?!\/(api|socket\.io)(\/|$))/, (_req, res) => res.sendFile(path.join(staticDir, "index.html")));
  }
  app.use(apiRateLimiter);
  app.use("/api", routes);
  app.use(errorHandler);

  return app;
};
