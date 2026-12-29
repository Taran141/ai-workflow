import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { NEVER, Subject } from "rxjs";
import { Task, Workflow } from "../../core/models/workflow.models";
import { AuthStateService } from "../../core/services/auth-state.service";
import { SocketService } from "../../core/services/socket.service";
import { testUser } from "../../../testing/test-user";
import { SharedModule } from "../../shared/shared.module";
import { WorkflowDetailsComponent } from "./workflow-details.component";

describe("WorkflowDetailsComponent", () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<WorkflowDetailsComponent>;
  let component: WorkflowDetailsComponent;
  let taskUpdated: Subject<unknown>;
  let workflowUpdated: Subject<unknown>;
  let commentAdded: Subject<unknown>;

  const workflow: Workflow = {
    _id: "w1",
    title: "Launch",
    status: "active",
    stages: [{ name: "Plan", order: 1 }],
    automationRules: [],
    createdAt: "2026-01-01T00:00:00.000Z"
  };
  const task = (overrides: Partial<Task>): Task => ({
    _id: "t1",
    title: "Task",
    workflowId: "w1",
    stageName: "Plan",
    status: "todo",
    priority: "medium",
    ...overrides
  });
  const answer = (tasks: Task[]) => httpTesting.expectOne("/api/workflows/w1").flush({ workflow, tasks });

  beforeEach(() => {
    taskUpdated = new Subject();
    workflowUpdated = new Subject();
    commentAdded = new Subject();
    const events: Record<string, Subject<unknown>> = {
      "task-updated": taskUpdated,
      "workflow-updated": workflowUpdated,
      "task-comment-added": commentAdded
    };
    TestBed.configureTestingModule({
      declarations: [WorkflowDetailsComponent],
      imports: [SharedModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: "w1" }) } } },
        {
          provide: SocketService,
          useValue: {
            on: (event: string) => events[event] ?? NEVER,
            joinWorkflow: () => undefined,
            leaveWorkflow: () => undefined
          }
        }
      ]
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(WorkflowDetailsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpTesting.expectOne("/api/users").flush({ items: [] });
    answer([task({}), task({ _id: "t2" })]);
    fixture.detectChanges();
  });

  afterEach(() => httpTesting.verify());

  it("keeps unsaved edits when a teammate changes something, and still shows the teammate's change", () => {
    component.taskEdits["t1"].priority = "high";

    taskUpdated.next({});
    answer([task({ status: "in_progress" }), task({ _id: "t2", status: "done" })]);

    expect(component.taskEdits["t1"].priority).toBe("high");
    expect(component.taskEdits["t1"].status).toBe("in_progress");
    expect(component.taskEdits["t2"].status).toBe("done");
  });

  it("follows the server again once the edit has been saved", () => {
    component.taskEdits["t1"].priority = "high";
    component.saveTask(component.tasks[0]);
    httpTesting.expectOne("/api/tasks/t1").flush(task({ priority: "high" }));
    // A teammate changed the same field between our save and the reload.
    answer([task({ priority: "low" }), task({ _id: "t2" })]);

    expect(component.taskEdits["t1"].priority).toBe("low");
  });

  it("shows a status change made elsewhere, and ignores other workflows", () => {
    workflowUpdated.next({ workflowId: "w2", status: "completed" });
    httpTesting.expectNone("/api/workflows/w1");

    workflowUpdated.next({ workflowId: "w1", status: "completed" });
    httpTesting.expectOne("/api/workflows/w1").flush({ workflow: { ...workflow, status: "completed" }, tasks: component.tasks });
    expect(component.workflow?.status).toBe("completed");
  });

  it("says so when the workflow is not available, instead of showing a blank page", () => {
    const missing = TestBed.createComponent(WorkflowDetailsComponent);
    missing.detectChanges();
    httpTesting.expectOne("/api/users").flush({ items: [] });
    httpTesting.expectOne("/api/workflows/w1").flush({}, { status: 404, statusText: "Not Found" });
    missing.detectChanges();
    expect((missing.nativeElement as HTMLElement).textContent).toContain("This workflow is not available");
  });

  it("closes the workflow when a role change takes away access to it", () => {
    const authState = TestBed.inject(AuthStateService);
    authState.setSession("token", testUser({ _id: "me", role: "admin" }));
    authState.setSession("token", testUser({ _id: "me", role: "user" }));
    httpTesting.expectOne("/api/workflows/w1").flush({}, { status: 404, statusText: "Not Found" });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain("This workflow is not available");
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain("Task Operations");
    localStorage.clear();
  });

  it("asks before unsaved task edits are lost, but not after signing out", () => {
    const authState = TestBed.inject(AuthStateService);
    authState.setSession("token", testUser({ _id: "me" }));
    const ask = spyOn(window, "confirm").and.returnValue(false);
    expect(component.confirmLeave()).toBeTrue();
    expect(ask).not.toHaveBeenCalled();

    component.taskEdits["t2"].stageName = "Other";
    expect(component.confirmLeave()).toBeFalse();
    expect(ask).toHaveBeenCalledTimes(1);

    authState.clearSession();
    expect(component.confirmLeave()).toBeTrue();
    localStorage.clear();
  });

  it("marks open tasks overdue only once their deadline day has passed", () => {
    const now = new Date();
    const day = (offset: number) => {
      const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset));
      return date.toISOString();
    };
    expect(component.isOverdue(task({ deadline: day(-1) }))).toBeTrue();
    expect(component.isOverdue(task({ deadline: day(0) }))).toBeFalse();
    expect(component.isOverdue(task({ deadline: day(-1), status: "done" }))).toBeFalse();
    expect(component.isOverdue(task({}))).toBeFalse();
  });

  it("does not accept a title or comment of only spaces", () => {
    component.taskForm.controls.title.setValue("   ");
    component.commentForm.controls.message.setValue(" \n ");
    expect(component.taskForm.controls.title.valid).toBeFalse();
    expect(component.commentForm.valid).toBeFalse();
    component.taskForm.controls.title.setValue(" ab ");
    component.commentForm.controls.message.setValue("ok\nthen");
    expect(component.taskForm.controls.title.valid).toBeTrue();
    expect(component.commentForm.valid).toBeTrue();
  });

  it("opens the chat at the newest message, follows it, and stays put for someone reading older ones", async () => {
    const comment = (n: number, authorId = "other") => ({
      _id: `c${n}`,
      taskId: "t1",
      workflowId: "w1",
      authorId,
      authorName: "Someone",
      message: `Message ${n}`,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
    TestBed.inject(AuthStateService).setSession("token", testUser({ _id: "me" }));
    const settle = async () => {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    };

    component.openConversation(component.tasks[0]);
    httpTesting.expectOne("/api/tasks/t1/comments").flush({ items: Array.from({ length: 30 }, (_, n) => comment(n)) });
    httpTesting.expectOne((req) => req.url === "/api/activity-logs").flush({ items: [] });
    await settle();

    const list = (fixture.nativeElement as HTMLElement).querySelector(".task-chat-thread")!;
    const fromEnd = () => list.scrollHeight - list.scrollTop - list.clientHeight;
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(fromEnd()).toBeLessThan(2);

    commentAdded.next(comment(30));
    await settle();
    expect(fromEnd()).toBeLessThan(2);

    list.scrollTop = 0;
    commentAdded.next(comment(31));
    await settle();
    expect(list.scrollTop).toBe(0);

    commentAdded.next(comment(32, "me"));
    await settle();
    expect(fromEnd()).toBeLessThan(2);
    localStorage.clear();
  });
});
