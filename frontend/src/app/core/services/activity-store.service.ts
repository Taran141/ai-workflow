import { Injectable } from "@angular/core";
import { BehaviorSubject, takeUntil } from "rxjs";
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
  private currentQuery: { entityType?: string; entityId?: string } = {};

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
      this.activitiesSubject.next([item, ...this.activitiesSubject.value].slice(0, 20));
    });
  }

  load(query?: { entityType?: string; entityId?: string }) {
    // Pages call this without a query when they open, and their filters then show "All".
    this.currentQuery = query ? { ...this.currentQuery, ...query } : {};
    this.api.get<ActivityResponse>("/activity-logs", {
      page: 1,
      limit: 20,
      entityType: this.currentQuery.entityType,
      entityId: this.currentQuery.entityId
    }).pipe(takeUntil(this.authState.signedOut$)).subscribe((response) => {
      this.activitiesSubject.next(response.items);
    });
  }
}
