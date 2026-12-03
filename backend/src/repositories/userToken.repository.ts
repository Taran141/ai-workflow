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

  /** Invalidates earlier unused tokens so only the most recent link works. */
  deleteUnused(userId: string, purpose: UserTokenPurpose) {
    return UserTokenModel.deleteMany({ userId, purpose, usedAt: { $exists: false } });
  }
}
