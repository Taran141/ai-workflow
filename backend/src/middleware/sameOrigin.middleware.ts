import { NextFunction, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

/**
 * CSRF defence for endpoints authenticated by the refresh cookie. The cookie is already SameSite=Strict; this also
 * rejects browser requests whose Origin is not the app's own. Requests without an Origin header (non-browser
 * clients) are allowed, since they cannot ride on a victim's cookie.
 */
export const requireSameOrigin = (req: Request, _res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (origin && origin !== env.FRONTEND_URL) {
    return next(new AppError(StatusCodes.FORBIDDEN, "Cross-origin request rejected"));
  }
  next();
};
