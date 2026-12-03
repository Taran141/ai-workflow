import { Schema, Types, model } from "mongoose";

export const userTokenPurposes = ["password_reset", "email_verification"] as const;
export type UserTokenPurpose = (typeof userTokenPurposes)[number];

/** Single-use tokens sent by email (password reset, email verification). Only the hash is stored. */
export interface UserTokenDocument {
  _id: string;
  userId: Types.ObjectId | string;
  purpose: UserTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userTokenSchema = new Schema<UserTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    purpose: { type: String, enum: userTokenPurposes, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    usedAt: { type: Date }
  },
  { timestamps: true }
);

export const UserTokenModel = model<UserTokenDocument>("UserToken", userTokenSchema);
