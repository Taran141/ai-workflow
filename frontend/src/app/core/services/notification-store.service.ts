import { Injectable } from "@angular/core";
import { BehaviorSubject, takeUntil } from "rxjs";
import { NotificationItem } from "../models/workflow.models";
import { ApiService } from "./api.service";
import { AuthStateService } from "./auth-state.service";
import { SocketService } from "./socket.service";

interface NotificationResponse {
  items: NotificationItem[];
}

interface NotificationCreatedPayload {
  notification: NotificationItem;
  unreadCount: number;
}

@Injectable({ providedIn: "root" })
export class NotificationStoreService {
  private readonly notificationsSubject = new BehaviorSubject<NotificationItem[]>([]);
  readonly notifications$ = this.notificationsSubject.asObservable();
  // The server's own count of unread in-app notifications; unlike the list it ignores the page's filters.
  private readonly unreadCountSubject = new BehaviorSubject(0);
  readonly unreadCount$ = this.unreadCountSubject.asObservable();
  private currentQuery: {
    channel?: "IN_APP" | "EMAIL" | "SMS";
    status?: "PENDING" | "SENT" | "FAILED" | "READ" | "SKIPPED";
    isRead?: boolean;
  } = {};

  constructor(
    private readonly api: ApiService,
    private readonly socket: SocketService,
    private readonly authState: AuthStateService
  ) {
    this.authState.signedOut$.subscribe(() => {
      this.currentQuery = {};
      this.notificationsSubject.next([]);
      this.unreadCountSubject.next(0);
    });
    this.socket.on<NotificationCreatedPayload>("notification-created").subscribe((payload) => {
      this.notificationsSubject.next([payload.notification, ...this.notificationsSubject.value]);
    });
    this.socket.on<{ unreadCount: number }>("notification-unread-count").subscribe(({ unreadCount }) => {
      this.unreadCountSubject.next(unreadCount);
    });
  }

  loadUnreadCount() {
    this.api
      .get<{ unreadCount: number }>("/notifications/unread-count")
      .pipe(takeUntil(this.authState.signedOut$))
      .subscribe(({ unreadCount }) => {
        this.unreadCountSubject.next(unreadCount);
      });
  }

  load(query?: {
    channel?: "IN_APP" | "EMAIL" | "SMS";
    status?: "PENDING" | "SENT" | "FAILED" | "READ" | "SKIPPED";
    isRead?: boolean;
  }) {
    // Pages call this without a query when they open, and their filters then show "All".
    this.currentQuery = query ? { ...this.currentQuery, ...query } : {};
    this.api
      .get<NotificationResponse>("/notifications", {
        page: 1,
        limit: 20,
        channel: this.currentQuery.channel,
        status: this.currentQuery.status,
        isRead: this.currentQuery.isRead
      })
      .pipe(takeUntil(this.authState.signedOut$))
      .subscribe((response) => {
        this.notificationsSubject.next(response.items);
      });
  }

  markAsRead(notificationId: string) {
    this.api.patch<NotificationItem>(`/notifications/${notificationId}/read`, {}).subscribe((updated) => {
      this.notificationsSubject.next(
        this.notificationsSubject.value.map((item) => (item._id === updated._id ? updated : item))
      );
    });
  }

  delete(notificationId: string) {
    this.api.delete<void>(`/notifications/${notificationId}`).subscribe(() => {
      this.notificationsSubject.next(this.notificationsSubject.value.filter((item) => item._id !== notificationId));
    });
  }
}
