import { Server } from "socket.io";
import { SocketEvents } from "../constants/events";

export const ADMIN_ROOM = "role:admin";
export const userRoom = (userId: string) => `user:${userId}`;
export const workflowRoom = (workflowId: string) => `workflow:${workflowId}`;

export class SocketGatewayService {
  private io?: Server;

  attach(io: Server) {
    this.io = io;
  }

  emitToWorkflow(workflowId: string, event: string, payload: unknown) {
    this.io?.to(workflowRoom(workflowId)).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.io?.to(userRoom(userId)).emit(event, payload);
  }

  /**
   * Reaches members, admins (who may see everything) and, given a workflow, everyone who has it open.
   * One emit to all rooms together, so nobody gets it twice.
   */
  emitToMembers(userIds: string[], event: string, payload: unknown, workflowId?: string) {
    const rooms = [...userIds.map(userRoom), ADMIN_ROOM, ...(workflowId ? [workflowRoom(workflowId)] : [])];
    this.io?.to(rooms).emit(event, payload);
  }

  /** Stops live updates of a workflow for people who may no longer see it. */
  removeFromWorkflow(workflowId: string, userIds: string[]) {
    if (userIds.length) {
      this.io?.in(userIds.map(userRoom)).socketsLeave(workflowRoom(workflowId));
    }
  }

  /** Drops a user's connections; their browser reconnects and gets rooms that match their current role. */
  disconnectUser(userId: string) {
    this.io?.in(userRoom(userId)).disconnectSockets();
  }

  emitNotificationCreated(userId: string, payload: unknown) {
    this.emitToUser(userId, SocketEvents.NOTIFICATION_CREATED, payload);
  }

  emitNotificationRead(userId: string, payload: unknown) {
    this.emitToUser(userId, SocketEvents.NOTIFICATION_READ, payload);
  }

  emitUnreadCount(userId: string, unreadCount: number) {
    this.emitToUser(userId, SocketEvents.NOTIFICATION_UNREAD_COUNT, { unreadCount });
  }

  emitTaskCommentAdded(workflowId: string, payload: unknown) {
    this.emitToWorkflow(workflowId, SocketEvents.TASK_COMMENT_ADDED, payload);
  }

  /** Sends an activity entry to the people who can see its workflow, plus admins (never to everyone). */
  emitActivity(payload: unknown, audienceUserIds: string[]) {
    this.emitToMembers(audienceUserIds, SocketEvents.ACTIVITY_ADDED, payload);
  }
}

export const socketGateway = new SocketGatewayService();
