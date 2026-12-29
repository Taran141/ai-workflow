import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, fakeAsync, tick } from "@angular/core/testing";
import { Observable } from "rxjs";
import { testUser } from "../../../testing/test-user";
import { ActivityStoreService } from "./activity-store.service";
import { AuthStateService } from "./auth-state.service";
import { NotificationStoreService } from "./notification-store.service";
import { WorkflowStoreService } from "./workflow-store.service";

describe("data stores", () => {
  let httpTesting: HttpTestingController;
  let authState: AuthStateService;
  let workflows: WorkflowStoreService;

  const expectList = () => httpTesting.expectOne((req) => req.url === "/api/workflows");
  const page = (ids: string[], total = ids.length, pageNumber = 1) => ({
    items: ids.map((_id) => ({ _id })),
    meta: { total, page: pageNumber, limit: 10 }
  });
  /** The stores replay their current value, so this reads it synchronously. */
  const current = <T>(value$: Observable<T>) => {
    let latest!: T;
    value$.subscribe((value) => (latest = value)).unsubscribe();
    return latest;
  };
  const shownIds = () => current(workflows.workflows$).map((workflow) => workflow._id);
  /** Call inside fakeAsync: the store's debounce timer starts when it is created. */
  const createWorkflowStore = () => (workflows = TestBed.inject(WorkflowStoreService));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    httpTesting = TestBed.inject(HttpTestingController);
    authState = TestBed.inject(AuthStateService);
    authState.setSession("token", testUser());
  });

  afterEach(() => {
    localStorage.clear();
    httpTesting.verify();
  });

  it("keeps loading workflows after a request has failed", fakeAsync(() => {
    createWorkflowStore();
    let loading = false;
    workflows.loading$.subscribe((value) => (loading = value));
    tick(300);
    expectList().flush({}, { status: 500, statusText: "Server Error" });
    expect(loading).toBeFalse();

    workflows.setSearch("plan");
    tick(300);
    expectList().flush(page(["w1"]));
    expect(shownIds()).toEqual(["w1"]);
  }));

  it("moves between pages, and starts again at page 1 for a new search", fakeAsync(() => {
    createWorkflowStore();
    tick(300);
    expectList().flush(page(["w1"], 18));

    workflows.setPage(2);
    tick(300);
    const second = expectList();
    expect(second.request.params.get("page")).toBe("2");
    second.flush(page(["w11"], 18, 2));

    workflows.setSearch("plan");
    tick(300);
    const searched = expectList();
    expect(searched.request.params.get("page")).toBe("1");
    searched.flush(page([]));
  }));

  it("goes back a page when the last item of the last page is gone", fakeAsync(() => {
    createWorkflowStore();
    workflows.setPage(2);
    tick(300);
    expectList().flush(page([], 10, 2));
    tick(300);
    const previous = expectList();
    expect(previous.request.params.get("page")).toBe("1");
    previous.flush(page(["w1"], 10));
  }));

  it("drops the last search and filters when a page opens", fakeAsync(() => {
    createWorkflowStore();
    workflows.setSearch("zzz");
    workflows.setStatus("draft");
    workflows.reset();
    tick(300);
    const list = expectList();
    expect(list.request.params.get("search")).toBeFalsy();
    expect(list.request.params.has("status")).toBeFalse();
    list.flush(page([]));

    const activity = TestBed.inject(ActivityStoreService);
    const logs = () => httpTesting.expectOne((req) => req.url === "/api/activity-logs");
    activity.load({ entityType: "task" });
    logs().flush({ items: [] });
    activity.load({ entityId: "t1" });
    const both = logs();
    expect(both.request.params.get("entityType")).toBe("task");
    both.flush({ items: [] });
    activity.load();
    const opened = logs();
    expect(opened.request.params.has("entityType") || opened.request.params.has("entityId")).toBeFalse();
    opened.flush({ items: [] });

    const notifications = TestBed.inject(NotificationStoreService);
    const inbox = () => httpTesting.expectOne((req) => req.url === "/api/notifications");
    notifications.load({ channel: "EMAIL" });
    inbox().flush({ items: [] });
    notifications.load();
    const all = inbox();
    expect(all.request.params.has("channel")).toBeFalse();
    all.flush({ items: [] });
  }));

  it("forgets everything when the user signs out, including answers that arrive late", fakeAsync(() => {
    createWorkflowStore();
    const notifications = TestBed.inject(NotificationStoreService);
    const activity = TestBed.inject(ActivityStoreService);
    tick(300);
    expectList().flush(page(["w1"], 18));
    notifications.load({ channel: "EMAIL" });
    httpTesting.expectOne((req) => req.url === "/api/notifications").flush({ items: [{ _id: "n1" }] });
    notifications.loadUnreadCount();
    httpTesting.expectOne("/api/notifications/unread-count").flush({ unreadCount: 4 });
    activity.load();
    httpTesting.expectOne((req) => req.url === "/api/activity-logs").flush({ items: [{ _id: "a1" }] });

    activity.load();
    const late = httpTesting.expectOne((req) => req.url === "/api/activity-logs");
    authState.clearSession();
    expect(late.cancelled).toBeTrue();
    tick(300);

    expect(shownIds()).toEqual([]);
    expect(current(notifications.notifications$)).toEqual([]);
    expect(current(notifications.unreadCount$)).toBe(0);
    expect(current(activity.activities$)).toEqual([]);

    // The next user does not inherit the previous user's filters either.
    authState.setSession("other", testUser({ _id: "64b000000000000000000002" }));
    notifications.load();
    const next = httpTesting.expectOne((req) => req.url === "/api/notifications");
    expect(next.request.params.has("channel")).toBeFalse();
    next.flush({ items: [] });
  }));
});
