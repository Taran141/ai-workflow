import { Schema, Types, model } from "mongoose";

export const userTokenPurposes = ["password_reset", "email_verification", "login_otp"] as const;
export type UserTokenPurpose = (typeof userTokenPurposes)[number];

/** Single-use tokens sent by email (password reset, email verification, sign-in codes). Only the hash is stored. */
export interface UserTokenDocument {
  _id: string;
  userId: Types.ObjectId | string;
  purpose: UserTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date;
  attempts: number;
  createdAt: Date;
  updatedAt: Date;
}

const userTokenSchema = new Schema<UserTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    purpose: { type: String, enum: userTokenPurposes, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    usedAt: { type: Date },
    // Wrong guesses at a sign-in code; the code stops working after a few.
    attempts: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export const UserTokenModel = model<UserTokenDocument>("UserToken", userTokenSchema);
