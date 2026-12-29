import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, fakeAsync, tick } from "@angular/core/testing";
import { NEVER, Observable, Subject } from "rxjs";
import { testUser } from "../../../testing/test-user";
import { ActivityStoreService } from "./activity-store.service";
import { AuthStateService } from "./auth-state.service";
import { NotificationStoreService } from "./notification-store.service";
import { SocketService } from "./socket.service";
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

  it("reloads what is shown when an admin changes this person's role, and only then", fakeAsync(() => {
    createWorkflowStore();
    tick(300);
    expectList().flush(page(["w1", "w2"]));
    const roles: string[] = [];
    authState.roleChanged$.subscribe((role) => roles.push(role));

    authState.setSession("refreshed", testUser());
    tick(300);
    httpTesting.expectNone((req) => req.url === "/api/workflows");

    authState.setSession("refreshed", testUser({ role: "admin" }));
    tick(300);
    expectList().flush(page(["w1", "w2", "w3"]));
    expect(shownIds()).toEqual(["w1", "w2", "w3"]);

    authState.clearSession();
    authState.setSession("other", testUser({ _id: "64b000000000000000000002" }));
    expect(roles).toEqual(["admin"]);
    tick(300);
    httpTesting.match(() => true);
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
    logs().flush({ items: [], meta: { total: 0 } });
    activity.load({ search: "plan" });
    const both = logs();
    expect(both.request.params.get("entityType")).toBe("task");
    both.flush({ items: [], meta: { total: 0 } });
    activity.load();
    const opened = logs();
    expect(opened.request.params.has("entityType") || opened.request.params.has("search")).toBeFalse();
    opened.flush({ items: [], meta: { total: 0 } });

    const notifications = TestBed.inject(NotificationStoreService);
    const inbox = () => httpTesting.expectOne((req) => req.url === "/api/notifications");
    notifications.load({ channel: "EMAIL" });
    inbox().flush({ items: [], meta: { total: 0 } });
    notifications.load();
    const all = inbox();
    expect(all.request.params.has("channel")).toBeFalse();
    all.flush({ items: [], meta: { total: 0 } });
  }));

  it("forgets everything when the user signs out, including answers that arrive late", fakeAsync(() => {
    createWorkflowStore();
    const notifications = TestBed.inject(NotificationStoreService);
    const activity = TestBed.inject(ActivityStoreService);
    tick(300);
    expectList().flush(page(["w1"], 18));
    notifications.load({ channel: "EMAIL" });
    httpTesting.expectOne((req) => req.url === "/api/notifications").flush({ items: [{ _id: "n1" }], meta: { total: 1 } });
    notifications.loadUnreadCount();
    httpTesting.expectOne("/api/notifications/unread-count").flush({ unreadCount: 4 });
    activity.load();
    httpTesting.expectOne((req) => req.url === "/api/activity-logs").flush({ items: [{ _id: "a1" }], meta: { total: 1 } });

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
    next.flush({ items: [], meta: { total: 0 } });
  }));

  it("shows older activity in steps, without repeating entries that new ones pushed down", () => {
    const events = new Subject<unknown>();
    spyOn(TestBed.inject(SocketService), "on").and.returnValue(events as unknown as Observable<never>);
    const store = TestBed.inject(ActivityStoreService);
    const entries = (from: number, count: number) => Array.from({ length: count }, (_, index) => ({ _id: `a${from + index}` }));
    const answer = (items: unknown[], total: number) => {
      const request = httpTesting.expectOne((req) => req.url === "/api/activity-logs");
      request.flush({ items, meta: { total } });
      return request.request.params.get("page");
    };
    store.load();
    answer(entries(0, 20), 25);
    expect(current(store.hasOlder$)).toBeTrue();

    events.next({ _id: "new" }); // pushes a19 off the first page, here and on the server
    store.loadOlder();
    expect(answer(entries(19, 6), 26)).toBe("2");
    const shown = current(store.activities$).map((item) => item._id);
    expect(shown.length).toBe(26);
    expect(new Set(shown).size).toBe(26);
    expect(current(store.hasOlder$)).toBeFalse();
  });

  it("only adds a live notification to the list when no filter is on", () => {
    const events = new Subject<unknown>();
    spyOn(TestBed.inject(SocketService), "on").and.callFake(
      (name: string) => (name === "notification-created" ? events : NEVER) as unknown as Observable<never>
    );
    const store = TestBed.inject(NotificationStoreService);
    const answer = (items: unknown[]) =>
      httpTesting.expectOne((req) => req.url === "/api/notifications").flush({ items, meta: { total: items.length } });
    store.load();
    answer([]);
    events.next({ notification: { _id: "n1" }, unreadCount: 1 });
    expect(current(store.notifications$).length).toBe(1);

    store.load({ channel: "EMAIL" });
    answer([]);
    events.next({ notification: { _id: "n2" }, unreadCount: 2 });
    answer([]); // asks the server, which knows what matches
    expect(current(store.notifications$)).toEqual([]);
  });
});
