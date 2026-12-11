import { UserTokenModel, UserTokenPurpose } from "../models/UserToken";

export class UserTokenRepository {
  create(data: { userId: string; purpose: UserTokenPurpose; tokenHash: string; expiresAt: Date }) {
    return UserTokenModel.create(data);
  }

  /** Marks a valid (unused, unexpired) token as used and returns it; null if it is invalid or already used. */
  consume(tokenHash: string, purpose: UserTokenPurpose) {
    return UserTokenModel.findOneAndUpdate(
      { tokenHash, purpose, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
      { usedAt: new Date() },
      { new: true }
    );
  }

  /**
   * Counts one attempt against the user's current code and returns it; null once it is used, expired or out of
   * attempts. Counting before comparing means parallel guesses cannot exceed the limit.
   */
  takeAttempt(userId: string, purpose: UserTokenPurpose, maxAttempts: number) {
    return UserTokenModel.findOneAndUpdate(
      { userId, purpose, usedAt: { $exists: false }, expiresAt: { $gt: new Date() }, attempts: { $lt: maxAttempts } },
      { $inc: { attempts: 1 } },
      { new: true }
    );
  }

  /** Invalidates earlier unused tokens so only the most recent link works. */
  deleteUnused(userId: string, purpose: UserTokenPurpose) {
    return UserTokenModel.deleteMany({ userId, purpose, usedAt: { $exists: false } });
  }
}
