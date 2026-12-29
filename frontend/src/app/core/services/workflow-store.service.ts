import { Injectable } from "@angular/core";
import { BehaviorSubject, EMPTY, catchError, debounceTime, finalize, switchMap, takeUntil } from "rxjs";
import { Workflow } from "../models/workflow.models";
import { ApiService } from "./api.service";
import { AuthStateService } from "./auth-state.service";
import { SocketService } from "./socket.service";

interface WorkflowListResponse {
  items: Workflow[];
  meta: { total: number; page: number; limit: number };
}

interface WorkflowQuery {
  search: string;
  status?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  page: number;
}

const DEFAULT_QUERY: WorkflowQuery = { search: "", sortBy: "createdAt", sortOrder: "desc", page: 1 };
const PAGE_SIZE = 10;

@Injectable({ providedIn: "root" })
export class WorkflowStoreService {
  private readonly workflowsSubject = new BehaviorSubject<Workflow[]>([]);
  private readonly loadingSubject = new BehaviorSubject<boolean>(false);
  private readonly pagingSubject = new BehaviorSubject({ page: 1, pages: 1 });
  private readonly querySubject = new BehaviorSubject<WorkflowQuery>(DEFAULT_QUERY);

  readonly workflows$ = this.workflowsSubject.asObservable();
  readonly loading$ = this.loadingSubject.asObservable();
  readonly paging$ = this.pagingSubject.asObservable();

  constructor(
    private readonly api: ApiService,
    private readonly socket: SocketService,
    private readonly authState: AuthStateService
  ) {
    this.authState.signedOut$.subscribe(() => {
      this.workflowsSubject.next([]);
      this.pagingSubject.next({ page: 1, pages: 1 });
      this.querySubject.next(DEFAULT_QUERY);
    });

    this.querySubject
      .pipe(
        // No distinctUntilChanged: refresh() repeats the same query on purpose to reload the list.
        debounceTime(300),
        switchMap((query) => {
          this.loadingSubject.next(true);
          return this.api
            .get<WorkflowListResponse>("/workflows", {
              search: query.search,
              status: query.status,
              sortBy: query.sortBy,
              sortOrder: query.sortOrder,
              page: query.page,
              limit: PAGE_SIZE
            })
            .pipe(
              takeUntil(this.authState.signedOut$),
              // The error interceptor shows the message; passed on, the error would end this stream for good.
              catchError(() => EMPTY),
              finalize(() => this.loadingSubject.next(false))
            );
        })
      )
      .subscribe(({ items, meta }) => {
        // The last item of the last page was deleted or filtered away.
        if (items.length === 0 && meta.page > 1) {
          this.setPage(meta.page - 1);
          return;
        }
        this.workflowsSubject.next(items);
        this.pagingSubject.next({ page: meta.page, pages: Math.max(1, Math.ceil(meta.total / PAGE_SIZE)) });
      });

    this.authState.roleChanged$.subscribe(() => this.refresh());
    this.socket.on<Workflow>("workflow-created").subscribe(() => this.refresh());
    this.socket.on("task-updated").subscribe(() => this.refresh());
    this.socket.on("workflow-updated").subscribe(() => this.refresh());
    this.socket.on("workflow-deleted").subscribe(() => this.refresh());
  }

  /** For a page that opens: its search box and filters start empty, so the list must too. */
  reset() {
    this.querySubject.next(DEFAULT_QUERY);
  }

  refresh(overrides?: Partial<WorkflowQuery>) {
    this.querySubject.next({ ...this.querySubject.value, ...overrides });
  }

  setSearch(search: string) {
    this.refresh({ search, page: 1 });
  }

  setStatus(status?: string) {
    this.refresh({ status, page: 1 });
  }

  setSort(sortBy?: string, sortOrder?: "asc" | "desc") {
    this.refresh({ sortBy, sortOrder, page: 1 });
  }

  setPage(page: number) {
    this.refresh({ page });
  }

  addOptimistic(workflow: Workflow) {
    this.workflowsSubject.next([workflow, ...this.workflowsSubject.value]);
  }

  removeWorkflow(workflowId: string) {
    this.workflowsSubject.next(this.workflowsSubject.value.filter((workflow) => workflow._id !== workflowId));
  }
}
