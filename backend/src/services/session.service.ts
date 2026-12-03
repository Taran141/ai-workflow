import { randomUUID } from "crypto";
import { StatusCodes } from "http-status-codes";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { RefreshTokenRepository } from "../repositories/refreshToken.repository";
import { AppError } from "../utils/AppError";
import { generateSecureToken, hashToken } from "../utils/secureToken";

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Two tabs can refresh at the same moment with the same cookie. A token rotated this recently is treated as a
 * concurrent refresh rather than theft, and simply gets another token in the same family.
 */
const CONCURRENT_REFRESH_GRACE_MS = 10_000;

export interface SessionContext {
  userAgent?: string;
  ip?: string;
}

export interface IssuedRefreshToken {
  refreshToken: string;
  expiresAt: Date;
}

const sessionExpired = () => new AppError(StatusCodes.UNAUTHORIZED, "Session expired, please sign in again");

/**
 * Refresh-token sessions with rotation and reuse detection: every refresh replaces the token, and presenting an
 * already-replaced token (outside the grace window) means it was copied, so the whole session is revoked.
 */
export class SessionService {
  constructor(private readonly refreshTokens = new RefreshTokenRepository()) {}

  async issue(userId: string, context: SessionContext, familyId: string = randomUUID()): Promise<IssuedRefreshToken> {
    const refreshToken = generateSecureToken();
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
    await this.refreshTokens.create({
      userId,
      tokenHash: hashToken(refreshToken),
      familyId,
      expiresAt,
      userAgent: context.userAgent?.slice(0, 300),
      ip: context.ip
    });
    return { refreshToken, expiresAt };
  }

  /** Exchanges a refresh token for a new one. Returns the session's user id. */
  async rotate(refreshToken: string, context: SessionContext): Promise<IssuedRefreshToken & { userId: string }> {
    const record = await this.refreshTokens.findByHash(hashToken(refreshToken));
    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw sessionExpired();
    }

    if (record.revokedAt) {
      const concurrentRefresh =
        record.revokedReason === "rotated" && Date.now() - record.revokedAt.getTime() < CONCURRENT_REFRESH_GRACE_MS;
      if (!concurrentRefresh) {
        if (record.revokedReason === "rotated") {
          await this.refreshTokens.revokeFamily(record.familyId, "reuse_detected");
          logger.warn("Refresh token reuse detected; session revoked", { userId: record.userId.toString(), familyId: record.familyId });
        }
        throw sessionExpired();
      }
    } else {
      // Null means another request rotated it between our read and this write: also a concurrent refresh.
      await this.refreshTokens.revokeIfActive(record._id.toString(), "rotated");
    }

    const userId = record.userId.toString();
    return { ...(await this.issue(userId, context, record.familyId)), userId };
  }

  /** Ends the session the token belongs to (every token in its family). */
  async revoke(refreshToken: string) {
    const record = await this.refreshTokens.findByHash(hashToken(refreshToken));
    if (record) {
      await this.refreshTokens.revokeFamily(record.familyId, "logout");
    }
  }

  revokeAllForUser(userId: string, reason: "password_reset" | "logout") {
    return this.refreshTokens.revokeAllForUser(userId, reason);
  }
}
