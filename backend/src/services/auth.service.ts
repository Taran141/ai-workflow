import bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import { StatusCodes } from "http-status-codes";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { Role } from "../constants/roles";
import { UserTokenPurpose } from "../models/UserToken";
import { UserRepository } from "../repositories/user.repository";
import { UserTokenRepository } from "../repositories/userToken.repository";
import { AppError } from "../utils/AppError";
import { buildEmailVerificationEmail, buildLoginCodeEmail, buildPasswordResetEmail } from "../utils/authEmailTemplates";
import { generateSecureToken, hashToken } from "../utils/secureToken";
import { EmailService } from "./email.service";
import { SessionContext, SessionService } from "./session.service";
import { TokenService } from "./token.service";

const PASSWORD_RESET_MINUTES = 30;
const EMAIL_VERIFICATION_HOURS = 24;
const LOGIN_CODE_MINUTES = 10;
const LOGIN_CODE_MAX_ATTEMPTS = 5;
// Compared against when the email is unknown, so a failed login takes as long whether or not the account exists.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("not-a-real-password", 10);

type SessionUser = { _id: { toString(): string }; email: string; role: Role };

export class AuthService {
  constructor(
    private readonly userRepository = new UserRepository(),
    private readonly tokenService = new TokenService(),
    private readonly sessionService = new SessionService(),
    private readonly userTokens = new UserTokenRepository(),
    private readonly emailService = new EmailService()
  ) {}

  async register(payload: { name: string; email: string; password: string; phone?: string }, context: SessionContext = {}) {
    const existing = await this.userRepository.findByEmail(payload.email);
    if (existing) {
      throw new AppError(StatusCodes.CONFLICT, "User already exists");
    }

    // The very first account bootstraps the workspace as its admin; everyone else starts as a regular user
    // and can be promoted by an admin.
    const account = {
      name: payload.name,
      email: payload.email,
      password: payload.password,
      phone: payload.phone,
      emailVerified: false
    };
    const admin = (await this.userRepository.count()) === 0 ? await this.userRepository.createBootstrapAdmin(account) : null;
    const user = admin ?? (await this.userRepository.create({ ...account, role: "user" }));

    await this.sendEmailVerification(user._id.toString(), user.name, user.email);
    return { user, ...(await this.startSession(user, context)) };
  }

  async login(payload: { email: string; password: string }, context: SessionContext = {}) {
    const user = await this.userRepository.findByEmail(payload.email);
    if (!user) {
      await bcrypt.compare(payload.password, DUMMY_PASSWORD_HASH);
      throw new AppError(StatusCodes.UNAUTHORIZED, "Invalid credentials");
    }
    if (!(await user.comparePassword(payload.password))) {
      throw new AppError(StatusCodes.UNAUTHORIZED, "Invalid credentials");
    }

    return { user, ...(await this.startSession(user, context)) };
  }

  /** Emails a 6-digit sign-in code. Always resolves the same way, so the response does not reveal which emails have accounts. */
  async requestLoginCode(email: string) {
    const user = await this.userRepository.findByEmail(email);
    if (!user) {
      return;
    }

    const userId = user._id.toString();
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await this.userTokens.deleteUnused(userId, "login_otp");
    // The user id is part of the hash so two users holding the same code never collide on the unique index.
    await this.userTokens.create({
      userId,
      purpose: "login_otp",
      tokenHash: hashToken(`${userId}:${code}`),
      expiresAt: new Date(Date.now() + LOGIN_CODE_MINUTES * 60 * 1000)
    });
    await this.deliverAuthEmail(user.email, buildLoginCodeEmail(user.name, code, LOGIN_CODE_MINUTES), code);
  }

  /** Signs in with an emailed code. Each code allows a few wrong guesses, then a new one must be requested. */
  async loginWithCode(payload: { email: string; code: string }, context: SessionContext = {}) {
    const invalid = new AppError(StatusCodes.UNAUTHORIZED, "This code is invalid or has expired");
    const user = await this.userRepository.findByEmail(payload.email);
    if (!user) {
      throw invalid;
    }

    const userId = user._id.toString();
    const record = await this.userTokens.takeAttempt(userId, "login_otp", LOGIN_CODE_MAX_ATTEMPTS);
    const tokenHash = hashToken(`${userId}:${payload.code}`);
    if (!record || record.tokenHash !== tokenHash || !(await this.userTokens.consume(tokenHash, "login_otp"))) {
      throw invalid;
    }

    return { user, ...(await this.startSession(user, context)) };
  }

  /** Exchanges the refresh cookie for a new access token (and a rotated refresh token). */
  async refresh(refreshToken: string, context: SessionContext = {}) {
    const session = await this.sessionService.rotate(refreshToken, context);
    const user = await this.userRepository.findById(session.userId);
    if (!user) {
      await this.sessionService.revoke(session.refreshToken);
      throw new AppError(StatusCodes.UNAUTHORIZED, "Session expired, please sign in again");
    }
    return { user, token: this.signAccessToken(user), refreshToken: session.refreshToken, refreshExpiresAt: session.expiresAt };
  }

  logout(refreshToken: string) {
    return this.sessionService.revoke(refreshToken);
  }

  async me(userId: string) {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AppError(StatusCodes.NOT_FOUND, "User not found");
    }
    return user;
  }

  /** Always resolves the same way, so the response does not reveal which emails have accounts. */
  async requestPasswordReset(email: string) {
    const user = await this.userRepository.findByEmail(email);
    if (!user) {
      return;
    }

    const token = await this.createUserToken(user._id.toString(), "password_reset", PASSWORD_RESET_MINUTES * 60 * 1000);
    const link = `${env.FRONTEND_URL}/auth/reset-password?token=${encodeURIComponent(token)}`;
    await this.deliverAuthEmail(user.email, buildPasswordResetEmail(user.name, link, PASSWORD_RESET_MINUTES), link);
  }

  /** Sets a new password and signs the user out everywhere (refresh tokens revoked, older access tokens rejected). */
  async resetPassword(token: string, newPassword: string) {
    const record = await this.userTokens.consume(hashToken(token), "password_reset");
    if (!record) {
      throw new AppError(StatusCodes.BAD_REQUEST, "This reset link is invalid or has expired");
    }

    const user = await this.userRepository.findByIdWithAuthFields(record.userId.toString());
    if (!user) {
      throw new AppError(StatusCodes.BAD_REQUEST, "This reset link is invalid or has expired");
    }

    user.password = newPassword;
    user.passwordChangedAt = new Date();
    await user.save();
    await this.sessionService.revokeAllForUser(user._id.toString(), "password_reset");
  }

  async verifyEmail(token: string) {
    const record = await this.userTokens.consume(hashToken(token), "email_verification");
    if (!record) {
      throw new AppError(StatusCodes.BAD_REQUEST, "This verification link is invalid or has expired");
    }
    const user = await this.userRepository.markEmailVerified(record.userId.toString());
    if (!user) {
      throw new AppError(StatusCodes.BAD_REQUEST, "This verification link is invalid or has expired");
    }
    return user;
  }

  async resendEmailVerification(userId: string) {
    const user = await this.me(userId);
    if (user.emailVerified) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Your email is already verified");
    }
    await this.sendEmailVerification(user._id.toString(), user.name, user.email);
  }

  /**
   * Turns a JWT into the current user. The role is read from the database rather than the token,
   * so promotions/demotions and deleted accounts take effect immediately; tokens issued before the last
   * password change are rejected.
   */
  async resolveSession(token: string): Promise<Express.UserPayload | null> {
    let claims: Express.UserPayload & { iat?: number };
    try {
      claims = this.tokenService.verify(token);
    } catch {
      return null;
    }

    const user = await this.userRepository.findByIdForSession(claims.userId);
    if (!user) {
      return null;
    }
    if (user.passwordChangedAt && (claims.iat ?? 0) < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      return null;
    }
    return { userId: user._id.toString(), email: user.email, role: user.role };
  }

  private signAccessToken(user: SessionUser) {
    return this.tokenService.sign({ userId: user._id.toString(), email: user.email, role: user.role });
  }

  private async startSession(user: SessionUser, context: SessionContext) {
    const session = await this.sessionService.issue(user._id.toString(), context);
    return { token: this.signAccessToken(user), refreshToken: session.refreshToken, refreshExpiresAt: session.expiresAt };
  }

  private async sendEmailVerification(userId: string, name: string, email: string) {
    const token = await this.createUserToken(userId, "email_verification", EMAIL_VERIFICATION_HOURS * 60 * 60 * 1000);
    const link = `${env.FRONTEND_URL}/auth/verify-email?token=${encodeURIComponent(token)}`;
    await this.deliverAuthEmail(email, buildEmailVerificationEmail(name, link, EMAIL_VERIFICATION_HOURS), link);
  }

  private async createUserToken(userId: string, purpose: UserTokenPurpose, validForMs: number) {
    await this.userTokens.deleteUnused(userId, purpose);
    const token = generateSecureToken();
    await this.userTokens.create({ userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + validForMs) });
    return token;
  }

  /** Sends an auth email. Failures are logged, not thrown, so they never block sign-up or reveal anything. */
  private async deliverAuthEmail(to: string, email: { subject: string; text: string; html: string }, link: string) {
    // `link` is printed in development when SMTP is not configured (for sign-in codes it is the code itself).
    try {
      const result = await this.emailService.send({ to, ...email });
      if (result.skipped && env.NODE_ENV !== "production") {
        // Without SMTP configured, print the link so the flow can still be tested locally.
        logger.info(`Email is not configured. "${email.subject}" link for ${to}: ${link}`);
      }
    } catch (error) {
      logger.error(`Failed to send "${email.subject}" email`, error);
    }
  }
}
