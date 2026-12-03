import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import mongoose from "mongoose";
import { lifecycle } from "../utils/lifecycle";

const router = Router();

const live = (_req: unknown, res: { json: (body: unknown) => void }) => res.json({ status: "ok" });

/** Liveness: the process is up and serving HTTP. Restart the container if this fails. */
router.get("/", live);
router.get("/live", live);

/** Readiness: dependencies are reachable and we are not shutting down. Stop routing traffic here if this fails. */
router.get("/ready", (_req, res) => {
  const database = mongoose.connection.readyState === mongoose.ConnectionStates.connected ? "up" : "down";
  const ready = database === "up" && !lifecycle.shuttingDown;
  res.status(ready ? StatusCodes.OK : StatusCodes.SERVICE_UNAVAILABLE).json({
    status: ready ? "ok" : "unavailable",
    checks: { database, shuttingDown: lifecycle.shuttingDown }
  });
});

export default router;
