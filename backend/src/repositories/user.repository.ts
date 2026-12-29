import { Role } from "../constants/roles";
import { UserModel } from "../models/User";
import { isDuplicateKeyError } from "../utils/mongo";

export class UserRepository {
  create(data: Record<string, unknown>) {
    return UserModel.create(data);
  }

  /** Creates the workspace's first admin, or returns null when someone else just became it. */
  async createBootstrapAdmin(data: Record<string, unknown>) {
    // The unique index decides the winner, so it has to exist before the insert.
    await UserModel.init();
    try {
      return await UserModel.create({ ...data, role: "admin", bootstrapAdmin: true });
    } catch (error) {
      if (isDuplicateKeyError(error, "bootstrapAdmin")) return null;
      throw error;
    }
  }

  count() {
    return UserModel.estimatedDocumentCount();
  }

  findMany() {
    return UserModel.find().sort({ name: 1 });
  }

  findByEmail(email: string) {
    return UserModel.findOne({ email }).select("+password");
  }

  findById(id: string) {
    return UserModel.findById(id);
  }

  /** Includes the hidden fields needed to change a password. */
  findByIdWithAuthFields(id: string) {
    return UserModel.findById(id).select("+password +passwordChangedAt");
  }

  /** Includes passwordChangedAt, needed to reject access tokens issued before a password reset. */
  findByIdForSession(id: string) {
    return UserModel.findById(id).select("+passwordChangedAt");
  }

  markEmailVerified(id: string) {
    return UserModel.findByIdAndUpdate(id, { emailVerified: true, emailVerifiedAt: new Date() }, { new: true });
  }

  findManyByIds(ids: string[]) {
    return UserModel.find({ _id: { $in: ids } });
  }

  hasAdmin() {
    return UserModel.exists({ role: "admin" });
  }

  updateRole(id: string, role: Role) {
    return UserModel.findByIdAndUpdate(id, { role }, { new: true, runValidators: true });
  }
}
