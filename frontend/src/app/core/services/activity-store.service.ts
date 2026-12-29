import { Injectable } from "@angular/core";
import { BehaviorSubject, Subscription, takeUntil } from "rxjs";
import { ActivityItem } from "../models/workflow.models";
import { ApiService } from "./api.service";
import { AuthStateService } from "./auth-state.service";
import { SocketService } from "./socket.service";

interface ActivityResponse {
  items: ActivityItem[];
}

@Injectable({ providedIn: "root" })
export class ActivityStoreService {
  private readonly activitiesSubject = new BehaviorSubject<ActivityItem[]>([]);
  readonly activities$ = this.activitiesSubject.asObservable();
  private currentQuery: { entityType?: string; search?: string } = {};
  private pending?: Subscription;

  constructor(
    private readonly api: ApiService,
    private readonly socket: SocketService,
    private readonly authState: AuthStateService
  ) {
    this.authState.signedOut$.subscribe(() => {
      this.currentQuery = {};
      this.activitiesSubject.next([]);
    });
    this.socket.on<ActivityItem>("activity-added").subscribe((item) => {
      if (this.currentQuery.entityType || this.currentQuery.search) {
        // Only the server knows whether the new entry matches the filters.
        this.load({});
        return;
      }
      this.activitiesSubject.next([item, ...this.activitiesSubject.value].slice(0, 20));
    });
  }

  load(query?: { entityType?: string; search?: string }) {
    // Pages call this without a query when they open, and their filters then show "All".
    this.currentQuery = query ? { ...this.currentQuery, ...query } : {};
    // A slow answer to an earlier search must not replace this one.
    this.pending?.unsubscribe();
    this.pending = this.api.get<ActivityResponse>("/activity-logs", {
      page: 1,
      limit: 20,
      entityType: this.currentQuery.entityType,
      search: this.currentQuery.search
    }).pipe(takeUntil(this.authState.signedOut$)).subscribe((response) => {
      this.activitiesSubject.next(response.items);
    });
  }
}
