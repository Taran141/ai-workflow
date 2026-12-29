import { StatusCodes } from "http-status-codes";
import { DomainEvents } from "../constants/events";
import { Role } from "../constants/roles";
import { UserRepository } from "../repositories/user.repository";
import { AppError } from "../utils/AppError";
import { eventBus } from "./eventBus.service";
import { socketGateway } from "./socketGateway.service";

export class UserService {
  constructor(private readonly userRepository = new UserRepository()) {}

  async list(viewer: Express.UserPayload) {
    const users = await this.userRepository.findMany();
    return users.map((user) => {
      const json = user.toJSON() as Record<string, unknown>;
      // The directory is for picking assignees; contact details stay private to admins and the user themselves.
      if (viewer.role !== "admin" && user._id.toString() !== viewer.userId) {
        delete json.email;
        delete json.phone;
        delete json.notificationPreferences;
      }
      return json;
    });
  }

  async updateRole(userId: string, role: Role, actor: Express.UserPayload) {
    if (userId === actor.userId) {
      throw new AppError(StatusCodes.BAD_REQUEST, "You cannot change your own role");
    }

    const existing = await this.userRepository.findById(userId);
    const user = existing && (await this.userRepository.updateRole(userId, role));
    if (!user) {
      throw new AppError(StatusCodes.NOT_FOUND, "User not found");
    }
    // Checked after the change: two admins removing each other at the same moment would both pass a check made before it.
    if (existing.role === "admin" && role !== "admin" && !(await this.userRepository.hasAdmin())) {
      await this.userRepository.updateRole(userId, "admin");
      throw new AppError(StatusCodes.CONFLICT, "The workspace needs at least one admin");
    }
    socketGateway.disconnectUser(userId);
    if (existing.role !== role) {
      eventBus.emit(DomainEvents.USER_ROLE_UPDATED, {
        userId,
        actorId: actor.userId,
        name: user.name,
        role,
        previousRole: existing.role
      });
    }
    return user;
  }
}
