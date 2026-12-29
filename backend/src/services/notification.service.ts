import { StatusCodes } from "http-status-codes";
import { Types } from "mongoose";
import { NotificationDocument } from "../models/Notification";
import { NotificationRepository } from "../repositories/notification.repository";
import { AppError } from "../utils/AppError";
import { isDuplicateKeyError } from "../utils/mongo";
import { buildPagination } from "../utils/pagination";
import { socketGateway } from "./socketGateway.service";

type NotificationChannel = NotificationDocument["channel"];
type NotificationType = NotificationDocument["type"];

interface ListNotificationsQuery {
  page?: number;
  limit?: number;
  channel?: NotificationChannel;
  type?: NotificationType;
  status?: NotificationDocument["status"];
  isRead?: boolean;
}

interface CreateNotificationInput {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  channel: NotificationChannel;
  status?: NotificationDocument["status"];
  isRead?: boolean;
  metadata?: Record<string, unknown>;
  /** Makes creation idempotent: a second call with the same key returns the existing notification. */
  dedupeKey?: string;
}

export class NotificationService {
  constructor(private readonly notificationRepository = new NotificationRepository()) {}

  async create(payload: CreateNotificationInput) {
    const { dedupeKey } = payload;
    if (dedupeKey) {
      const existing = await this.notificationRepository.findByDedupeKey(dedupeKey);
      if (existing) return existing;
    }

    let notification;
    try {
      notification = await this.notificationRepository.create({
        ...payload,
        status: payload.status ?? (payload.channel === "IN_APP" ? "SENT" : "PENDING"),
        isRead: payload.isRead ?? false
      });
    } catch (error) {
      const existing = dedupeKey && isDuplicateKeyError(error) ? await this.notificationRepository.findByDedupeKey(dedupeKey) : null;
      if (existing) return existing;
      throw error;
    }

    if (notification.channel === "IN_APP" && !notification.isRead) {
      const unreadCount = await this.notificationRepository.countUnread(payload.userId);
      socketGateway.emitNotificationCreated(payload.userId, { notification, unreadCount });
      socketGateway.emitUnreadCount(payload.userId, unreadCount);
    }

    return notification;
  }

  async list(userId: string, query: ListNotificationsQuery) {
    const { skip, page: safePage, limit: safeLimit } = buildPagination(query.page, query.limit);
    const filter: Record<string, unknown> = { userId };
    if (query.channel) filter.channel = query.channel;
    if (query.type) filter.type = query.type;
    if (query.status) filter.status = query.status;
    if (typeof query.isRead === "boolean") {
      filter.isRead = query.isRead;
      // Only in-app notifications can be read, so only they count as unread (as in countUnread).
      if (!query.channel) filter.channel = "IN_APP";
    }

    const [items, total] = await Promise.all([
      this.notificationRepository.findByUserId(filter, skip, safeLimit),
      this.notificationRepository.countByUserId(filter)
    ]);

    return { items, meta: { page: safePage, limit: safeLimit, total } };
  }

  // Counted from the database every time (indexed), so every server reports the same number.
  async getUnreadCount(userId: string) {
    return { unreadCount: await this.notificationRepository.countUnread(userId) };
  }

  async markAsRead(notificationId: string, userId: string) {
    const current = await this.notificationRepository.findById(notificationId, userId);
    if (!current) {
      throw new AppError(StatusCodes.NOT_FOUND, "Notification not found");
    }

    const notification = current.isRead ? current : await this.notificationRepository.markAsRead(notificationId, userId);
    if (!notification) {
      throw new AppError(StatusCodes.NOT_FOUND, "Notification not found");
    }

    const unreadCount = await this.notificationRepository.countUnread(userId);

    socketGateway.emitNotificationRead(userId, { notification, unreadCount });
    socketGateway.emitUnreadCount(userId, unreadCount);
    return notification;
  }

  async delete(notificationId: string, userId: string) {
    const existing = await this.notificationRepository.findById(notificationId, userId);
    if (!existing) {
      throw new AppError(StatusCodes.NOT_FOUND, "Notification not found");
    }

    const deleted = await this.notificationRepository.delete(notificationId, userId);
    if (!deleted) {
      throw new AppError(StatusCodes.NOT_FOUND, "Notification not found");
    }

    if (existing.channel === "IN_APP" && !existing.isRead) {
      const unreadCount = await this.notificationRepository.countUnread(userId);
      socketGateway.emitUnreadCount(userId, unreadCount);
    }

    return deleted;
  }

  /** Who has not read the last news about comments on this task yet. */
  getUserIdsWithUnreadComments(taskId: string) {
    return this.notificationRepository.findDistinctUserIds({ "metadata.commentedTaskId": taskId, channel: "IN_APP", isRead: false });
  }

  /** For someone who has the conversation in front of them. While this stays unread, new comments don't notify them. */
  async markCommentsAsRead(taskId: string, userId: string) {
    const unread = await this.notificationRepository.findByUserId({ userId, "metadata.commentedTaskId": taskId, channel: "IN_APP", isRead: false }, 0, 20);
    await Promise.all(unread.map((notification) => this.markAsRead(notification._id.toString(), userId)));
  }

  /** Removes every notification that points at a workflow (used when the workflow is deleted). */
  async deleteForWorkflow(workflowId: string) {
    // Older records stored the id as an ObjectId, newer ones as a string.
    const filter = { "metadata.workflowId": { $in: [workflowId, new Types.ObjectId(workflowId)] } };
    const affectedUserIds = await this.notificationRepository.findDistinctUserIds({ ...filter, channel: "IN_APP", isRead: false });
    await this.notificationRepository.deleteMany(filter);

    await Promise.all(
      affectedUserIds.map(async (userId) => {
        const { unreadCount } = await this.getUnreadCount(userId);
        socketGateway.emitUnreadCount(userId, unreadCount);
      })
    );
  }

  async markAsSent(notificationId: string, providerMessageId?: string) {
    return this.notificationRepository.update(notificationId, {
      status: "SENT",
      providerMessageId,
      lastAttemptAt: new Date(),
      $inc: { attempts: 1 }
    });
  }

  async markAsFailed(notificationId: string, failureReason: string) {
    return this.notificationRepository.update(notificationId, {
      status: "FAILED",
      failureReason,
      lastAttemptAt: new Date(),
      $inc: { attempts: 1 }
    });
  }

  async markAsSkipped(notificationId: string, failureReason: string) {
    return this.notificationRepository.update(notificationId, {
      status: "SKIPPED",
      failureReason,
      lastAttemptAt: new Date()
    });
  }
}
