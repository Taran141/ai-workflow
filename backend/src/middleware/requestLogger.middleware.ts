import { randomUUID } from "crypto";
import { IncomingMessage, ServerResponse } from "http";
import { pinoHttp } from "pino-http";
import { baseLogger } from "../config/logger";

const REQUEST_ID_HEADER = "x-request-id";
const isValidRequestId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,128}$/.test(value);

/**
 * Logs every request with a request id. An incoming X-Request-Id (e.g. from a load balancer) is reused,
 * otherwise one is generated; it is echoed back in the response and attached to every log line of the request
 * (`req.log`), so a user-reported error can be traced end to end.
 */
export const requestLogger = pinoHttp({
  logger: baseLogger,
  genReqId: (req: IncomingMessage, res: ServerResponse) => {
    const incoming = req.headers[REQUEST_ID_HEADER];
    const id = isValidRequestId(incoming) ? incoming : randomUUID();
    res.setHeader("X-Request-Id", id);
    return id;
  },
  customLogLevel: (_req, res, error) => (error || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
  autoLogging: {
    // Health checks run every few seconds and would drown out real traffic.
    ignore: (req) => Boolean(req.url?.startsWith("/api/health"))
  },
  // Evaluated when the request completes, so the authenticated user is known by then.
  customProps: (req) => {
    const userId = (req as IncomingMessage & { user?: Express.UserPayload }).user?.userId;
    return userId ? { userId } : {};
  },
  serializers: {
    // Express's req.ip honours "trust proxy", so behind nginx this is the real client, not the proxy.
    req: (req) => ({ id: req.id, method: req.method, url: req.url, ip: (req.raw as { ip?: string }).ip ?? req.remoteAddress }),
    res: (res) => ({ statusCode: res.statusCode })
  }
});
