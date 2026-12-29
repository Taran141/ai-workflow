import bcrypt from "bcryptjs";
import { Schema, model } from "mongoose";
import { Role } from "../constants/roles";

export interface UserDocument {
  _id: string;
  name: string;
  email: string;
  password: string;
  phone?: string;
  role: Role;
  emailVerified: boolean;
  emailVerifiedAt?: Date;
  passwordChangedAt?: Date;
  bootstrapAdmin?: boolean;
  notificationPreferences?: {
    email: {
      workflowCreated: boolean;
      taskAssigned: boolean;
      taskCompleted: boolean;
      meetings: boolean;
    };
    sms: {
      taskAssigned: boolean;
      workflowStatusUpdated: boolean;
    };
  };
  comparePassword(candidate: string): Promise<boolean>;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, index: true, lowercase: true },
    password: { type: String, required: true, minlength: 8, select: false },
    phone: { type: String, trim: true },
    role: { type: String, enum: ["admin", "user"], default: "user", index: true },
    // Defaults to true so accounts created before email verification existed keep receiving email;
    // AuthService.register sets it to false for new sign-ups until they confirm their address.
    emailVerified: { type: Boolean, default: true },
    emailVerifiedAt: { type: Date },
    // Access tokens issued before this moment are rejected (set on password reset).
    passwordChangedAt: { type: Date, select: false },
    // Set only on the workspace's first admin; the unique index means two simultaneous first sign-ups cannot both get it.
    bootstrapAdmin: { type: Boolean, unique: true, sparse: true, select: false },
    notificationPreferences: {
      email: {
        workflowCreated: { type: Boolean, default: true },
        taskAssigned: { type: Boolean, default: true },
        taskCompleted: { type: Boolean, default: true },
        meetings: { type: Boolean, default: true }
      },
      sms: {
        taskAssigned: { type: Boolean, default: false },
        workflowStatusUpdated: { type: Boolean, default: false }
      }
    }
  },
  {
    timestamps: true,
    toJSON: {
      // Never serialize the password hash, even when a query explicitly selected it.
      transform: (_doc, ret) => {
        const { password: _password, passwordChangedAt: _passwordChangedAt, bootstrapAdmin: _bootstrapAdmin, __v: _version, ...safe } = ret;
        return safe;
      }
    }
  }
);

userSchema.pre("save", async function hashPassword(next) {
  if (!this.isModified("password")) {
    return next();
  }
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate: string) {
  return bcrypt.compare(candidate, this.password);
};

export const UserModel = model<UserDocument>("User", userSchema);
