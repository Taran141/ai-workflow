import { Role } from "../constants/roles";
import { UserModel } from "../models/User";

export class UserRepository {
  create(data: Record<string, unknown>) {
    return UserModel.create(data);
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

  updateRole(id: string, role: Role) {
    return UserModel.findByIdAndUpdate(id, { role }, { new: true, runValidators: true });
  }
}
