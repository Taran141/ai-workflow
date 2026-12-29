import { Injectable } from "@angular/core";
import { BehaviorSubject, Subscription, combineLatest, map, takeUntil } from "rxjs";
import { ActivityItem } from "../models/workflow.models";
import { ApiService } from "./api.service";
import { AuthStateService } from "./auth-state.service";
import { SocketService } from "./socket.service";

interface ActivityResponse {
  items: ActivityItem[];
  meta: { total: number };
}

const PAGE_SIZE = 20;

@Injectable({ providedIn: "root" })
export class ActivityStoreService {
  private readonly activitiesSubject = new BehaviorSubject<ActivityItem[]>([]);
  readonly activities$ = this.activitiesSubject.asObservable();
  private readonly totalSubject = new BehaviorSubject(0);
  readonly hasOlder$ = combineLatest([this.activitiesSubject, this.totalSubject]).pipe(map(([items, total]) => total > items.length));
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
      this.totalSubject.next(0);
    });
    this.authState.roleChanged$.subscribe(() => this.load({}));
    this.socket.on<ActivityItem>("activity-added").subscribe((item) => {
      const shown = this.activitiesSubject.value;
      if (this.currentQuery.entityType || this.currentQuery.search) {
        // Only the server knows whether the new entry matches the filters. Reloading would close the older entries, though.
        if (shown.length <= PAGE_SIZE) this.load({});
        return;
      }
      this.totalSubject.next(this.totalSubject.value + 1);
      this.activitiesSubject.next([item, ...shown].slice(0, Math.max(PAGE_SIZE, shown.length)));
    });
  }

  load(query?: { entityType?: string; search?: string }) {
    // Pages call this without a query when they open, and their filters then show "All".
    this.currentQuery = query ? { ...this.currentQuery, ...query } : {};
    this.fetch(1);
  }

  loadOlder() {
    this.fetch(Math.floor(this.activitiesSubject.value.length / PAGE_SIZE) + 1);
  }

  private fetch(page: number) {
    // A slow answer to an earlier search must not replace this one.
    this.pending?.unsubscribe();
    this.pending = this.api.get<ActivityResponse>("/activity-logs", {
      page,
      limit: PAGE_SIZE,
      entityType: this.currentQuery.entityType,
      search: this.currentQuery.search
    }).pipe(takeUntil(this.authState.signedOut$)).subscribe(({ items, meta }) => {
      const shown = page === 1 ? [] : this.activitiesSubject.value;
      // Entries that arrived meanwhile push others onto the next page, so some come twice.
      const known = new Set(shown.map((item) => item._id));
      this.totalSubject.next(meta.total);
      this.activitiesSubject.next([...shown, ...items.filter((item) => !known.has(item._id))]);
    });
  }
}
