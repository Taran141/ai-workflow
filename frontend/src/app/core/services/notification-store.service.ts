import { Injectable } from "@angular/core";
import { BehaviorSubject, Subscription, combineLatest, map, takeUntil } from "rxjs";
import { NotificationItem } from "../models/workflow.models";
import { ApiService } from "./api.service";
import { AuthStateService } from "./auth-state.service";
import { SocketService } from "./socket.service";

interface NotificationResponse {
  items: NotificationItem[];
  meta: { total: number };
}

interface NotificationCreatedPayload {
  notification: NotificationItem;
  unreadCount: number;
}

const PAGE_SIZE = 20;

@Injectable({ providedIn: "root" })
export class NotificationStoreService {
  private readonly notificationsSubject = new BehaviorSubject<NotificationItem[]>([]);
  readonly notifications$ = this.notificationsSubject.asObservable();
  private readonly totalSubject = new BehaviorSubject(0);
  readonly hasOlder$ = combineLatest([this.notificationsSubject, this.totalSubject]).pipe(map(([items, total]) => total > items.length));
  // The server's own count of unread in-app notifications; unlike the list it ignores the page's filters.
  private readonly unreadCountSubject = new BehaviorSubject(0);
  readonly unreadCount$ = this.unreadCountSubject.asObservable();
  private currentQuery: {
    channel?: "IN_APP" | "EMAIL" | "SMS";
    status?: "PENDING" | "SENT" | "FAILED" | "READ" | "SKIPPED";
    isRead?: boolean;
  } = {};
  private pending?: Subscription;

  constructor(
    private readonly api: ApiService,
    private readonly socket: SocketService,
    private readonly authState: AuthStateService
  ) {
    this.authState.signedOut$.subscribe(() => {
      this.currentQuery = {};
      this.notificationsSubject.next([]);
      this.totalSubject.next(0);
      this.unreadCountSubject.next(0);
    });
    this.socket.on<NotificationCreatedPayload>("notification-created").subscribe((payload) => {
      const shown = this.notificationsSubject.value;
      if (Object.values(this.currentQuery).some((value) => value !== undefined)) {
        // Only the server knows whether the new one matches the filters. Reloading would close the older ones, though.
        if (shown.length <= PAGE_SIZE) this.load({});
        return;
      }
      this.totalSubject.next(this.totalSubject.value + 1);
      this.notificationsSubject.next([payload.notification, ...shown]);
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
    this.fetch(1);
  }

  loadOlder() {
    this.fetch(Math.floor(this.notificationsSubject.value.length / PAGE_SIZE) + 1);
  }

  private fetch(page: number) {
    // A slow answer to an earlier filter must not replace this one.
    this.pending?.unsubscribe();
    this.pending = this.api
      .get<NotificationResponse>("/notifications", {
        page,
        limit: PAGE_SIZE,
        channel: this.currentQuery.channel,
        status: this.currentQuery.status,
        isRead: this.currentQuery.isRead
      })
      .pipe(takeUntil(this.authState.signedOut$))
      .subscribe(({ items, meta }) => {
        const shown = page === 1 ? [] : this.notificationsSubject.value;
        // Notifications that arrived meanwhile push others onto the next page, so some come twice.
        const known = new Set(shown.map((item) => item._id));
        this.totalSubject.next(meta.total);
        this.notificationsSubject.next([...shown, ...items.filter((item) => !known.has(item._id))]);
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
      this.totalSubject.next(this.totalSubject.value - 1);
      this.notificationsSubject.next(this.notificationsSubject.value.filter((item) => item._id !== notificationId));
    });
  }
}
