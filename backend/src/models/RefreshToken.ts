import { Schema, Types, model } from "mongoose";

export const refreshTokenRevokeReasons = ["rotated", "logout", "reuse_detected", "password_reset"] as const;

/**
 * One refresh token per row. All tokens issued from the same login share a `familyId`; each refresh revokes the
 * current token ("rotated") and issues the next one in the family.
 */
export interface RefreshTokenDocument {
  _id: string;
  userId: Types.ObjectId | string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt?: Date;
  revokedReason?: (typeof refreshTokenRevokeReasons)[number];
  userAgent?: string;
  ip?: string;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<RefreshTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    // MongoDB deletes rows automatically once they expire.
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: { type: Date },
    revokedReason: { type: String, enum: refreshTokenRevokeReasons },
    userAgent: { type: String },
    ip: { type: String }
  },
  { timestamps: true }
);

export const RefreshTokenModel = model<RefreshTokenDocument>("RefreshToken", refreshTokenSchema);
