import { CookieOptions, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { cookieSecure } from "../config/env";
import { AuthService } from "../services/auth.service";
import { SessionContext } from "../services/session.service";
import { AppError } from "../utils/AppError";

const authService = new AuthService();

export const REFRESH_COOKIE = "refresh_token";

// httpOnly: unreadable by JavaScript (so XSS cannot steal it); path: only sent to the auth endpoints.
const refreshCookieOptions = (expires?: Date): CookieOptions => ({
  httpOnly: true,
  secure: cookieSecure,
  sameSite: "strict",
  path: "/api/auth",
  ...(expires ? { expires } : {})
});

const sessionContext = (req: Request): SessionContext => ({ userAgent: req.get("user-agent"), ip: req.ip });

const readRefreshCookie = (req: Request): string | undefined => {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === "string" && value ? value : undefined;
};

const sendSession = (
  res: Response,
  status: number,
  session: { user: unknown; token: string; refreshToken: string; refreshExpiresAt: Date }
) => {
  res.cookie(REFRESH_COOKIE, session.refreshToken, refreshCookieOptions(session.refreshExpiresAt));
  res.status(status).json({ user: session.user, token: session.token });
};

export class AuthController {
  async register(req: Request, res: Response) {
    sendSession(res, StatusCodes.CREATED, await authService.register(req.body, sessionContext(req)));
  }

  async login(req: Request, res: Response) {
    sendSession(res, StatusCodes.OK, await authService.login(req.body, sessionContext(req)));
  }

  async requestLoginCode(req: Request, res: Response) {
    await authService.requestLoginCode(req.body.email);
    res.status(StatusCodes.OK).json({ message: "If an account exists for that email, a sign-in code has been sent." });
  }

  async loginWithCode(req: Request, res: Response) {
    sendSession(res, StatusCodes.OK, await authService.loginWithCode(req.body, sessionContext(req)));
  }

  async refresh(req: Request, res: Response) {
    const refreshToken = readRefreshCookie(req);
    if (!refreshToken) {
      throw new AppError(StatusCodes.UNAUTHORIZED, "Not signed in");
    }
    try {
      sendSession(res, StatusCodes.OK, await authService.refresh(refreshToken, sessionContext(req)));
    } catch (error) {
      res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
      throw error;
    }
  }

  async logout(req: Request, res: Response) {
    const refreshToken = readRefreshCookie(req);
    if (refreshToken) {
      await authService.logout(refreshToken);
    }
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
    res.status(StatusCodes.NO_CONTENT).send();
  }

  async me(req: Request, res: Response) {
    res.status(StatusCodes.OK).json(await authService.me(req.user!.userId));
  }

  async forgotPassword(req: Request, res: Response) {
    await authService.requestPasswordReset(req.body.email);
    res.status(StatusCodes.OK).json({ message: "If an account exists for that email, a reset link has been sent." });
  }

  async resetPassword(req: Request, res: Response) {
    await authService.resetPassword(req.body.token, req.body.password);
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
    res.status(StatusCodes.OK).json({ message: "Your password has been changed. Please sign in." });
  }

  async verifyEmail(req: Request, res: Response) {
    res.status(StatusCodes.OK).json(await authService.verifyEmail(req.body.token));
  }

  async resendVerification(req: Request, res: Response) {
    await authService.resendEmailVerification(req.user!.userId);
    res.status(StatusCodes.OK).json({ message: "Verification email sent." });
  }
}
