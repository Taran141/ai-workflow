import { RefreshTokenDocument, RefreshTokenModel } from "../models/RefreshToken";

type RevokeReason = NonNullable<RefreshTokenDocument["revokedReason"]>;

export class RefreshTokenRepository {
  create(data: Partial<RefreshTokenDocument>) {
    return RefreshTokenModel.create(data);
  }

  findByHash(tokenHash: string) {
    return RefreshTokenModel.findOne({ tokenHash });
  }

  /** Atomically revokes a token that is still active; returns null if another request revoked it first. */
  revokeIfActive(id: string, reason: RevokeReason) {
    return RefreshTokenModel.findOneAndUpdate(
      { _id: id, revokedAt: { $exists: false } },
      { revokedAt: new Date(), revokedReason: reason },
      { new: true }
    );
  }

  findNewerInFamily(token: RefreshTokenDocument) {
    return RefreshTokenModel.find({ familyId: token.familyId, createdAt: { $gt: token.createdAt } });
  }

  /** Atomically restarts a rotated token's grace window; returns null if another request did so first. */
  renewRotation(token: RefreshTokenDocument, now: Date) {
    return RefreshTokenModel.findOneAndUpdate({ _id: token._id, revokedAt: token.revokedAt }, { revokedAt: now });
  }

  supersedeOlderThan(familyId: string, now: Date) {
    return RefreshTokenModel.updateMany(
      { familyId, revokedAt: { $exists: false }, createdAt: { $lt: now } },
      { revokedAt: now, revokedReason: "superseded" }
    );
  }

  revokeFamily(familyId: string, reason: RevokeReason) {
    return RefreshTokenModel.updateMany({ familyId, revokedAt: { $exists: false } }, { revokedAt: new Date(), revokedReason: reason });
  }

  revokeAllForUser(userId: string, reason: RevokeReason) {
    return RefreshTokenModel.updateMany({ userId, revokedAt: { $exists: false } }, { revokedAt: new Date(), revokedReason: reason });
  }
}
