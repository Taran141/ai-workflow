import { HttpErrorResponse } from "@angular/common/http";
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from "@angular/core";
import { FormBuilder, Validators } from "@angular/forms";
import { MatSnackBar } from "@angular/material/snack-bar";
import { ActivatedRoute, Router } from "@angular/router";
import { Subject, forkJoin, takeUntil } from "rxjs";
import { User } from "../../core/models/auth.models";
import { ActivityItem, Task, TaskComment, Workflow } from "../../core/models/workflow.models";
import { ApiService } from "../../core/services/api.service";
import { AuthStateService } from "../../core/services/auth-state.service";
import { SocketService } from "../../core/services/socket.service";
import { UserDirectoryService } from "../../core/services/user-directory.service";

interface TaskCommentsResponse {
  items: TaskComment[];
}

interface ActivityResponse {
  items: ActivityItem[];
}

interface TaskEdit {
  status: Task["status"];
  priority: Task["priority"];
  assignedTo: string;
  stageName: string;
  deadline: string;
}

@Component({
  selector: "app-workflow-details",
  template: `
    <div class="surface-card panel" *ngIf="loadFailed && !workflow">
      <div class="empty-state">
        <mat-icon>search_off</mat-icon>
        <strong>This workflow is not available</strong>
        <p>It may have been deleted, or you are not one of its participants.</p>
        <a routerLink="/workflows" class="panel-link">Back to workflows</a>
      </div>
    </div>

    <div class="page-header" *ngIf="workflow">
      <div>
        <a routerLink="/workflows" class="back-link"><mat-icon>chevron_left</mat-icon>Workflow Builder</a>
        <div class="eyebrow">Workflow operations</div>
        <h1 class="page-title">{{ workflow.title }}</h1>
        <p class="page-subtitle">{{ workflow.description || 'Structured workflow with live task orchestration.' }}</p>
      </div>
      <div class="workflow-header-actions">
        <label class="auth-field compact-field" *ngIf="canManageWorkflow">
          <span class="auth-label">Workflow status</span>
          <select
            class="auth-input auth-select"
            [ngModel]="workflow.status"
            (ngModelChange)="updateWorkflowStatus($event)"
            [ngModelOptions]="{ standalone: true }"
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <div class="status-pill" [attr.data-status]="workflow.status">{{ workflow.status | titlecase }}</div>
      </div>
    </div>

    <section class="two-col-layout workflow-overview" *ngIf="workflow">
      <div class="surface-card panel">
        <div class="panel-heading">
          <div>
            <h3>Workflow Timeline</h3>
            <p>These stages shape how work moves from intake to completion.</p>
          </div>
        </div>
        <div class="timeline-item stage-item" *ngFor="let stage of workflow.stages">
          <span class="stage-num">{{ stage.order }}</span>
          <strong>{{ stage.name }}</strong>
        </div>
      </div>

      <div class="surface-card panel">
        <div class="panel-heading">
          <div>
            <h3>Automation Rules</h3>
            <p>These run automatically whenever a task in this workflow is completed.</p>
          </div>
        </div>
        <div class="empty-state compact" *ngIf="workflow.automationRules.length === 0">
          <mat-icon>bolt</mat-icon>
          <p>No automation rules were defined for this workflow.</p>
        </div>
        <div class="timeline-item rule-item" *ngFor="let rule of workflow.automationRules">
          <strong>{{ ruleLabels[rule.trigger] ?? rule.trigger }}</strong>
          <div>{{ ruleLabels[rule.action] ?? rule.action }}</div>
        </div>
      </div>
    </section>

    <section class="surface-card panel task-operations-panel" *ngIf="workflow">
      <div class="panel-heading">
        <div>
          <h3>Task Operations</h3>
          <p>Assign owners, adjust priorities, and keep delivery moving without leaving the workflow.</p>
        </div>
        <div class="status-pill">{{ tasks.length }} {{ tasks.length === 1 ? 'task' : 'tasks' }}</div>
      </div>

      <!-- Phones keep the new-task form folded away until asked for. -->
      <button type="button" class="new-task-toggle" (click)="showTaskForm = !showTaskForm" [attr.aria-expanded]="showTaskForm">
        {{ showTaskForm ? 'Close new task form' : '+ New task' }}
      </button>

      <form class="form-grid task-create-form" [class.mobile-hidden]="!showTaskForm" [formGroup]="taskForm" (ngSubmit)="createTask()">
        <div class="grid grid-2">
          <label class="auth-field">
            <span class="auth-label">Task title</span>
            <input class="auth-input" type="text" formControlName="title" placeholder="Prepare access checklist" />
          </label>

          <label class="auth-field">
            <span class="auth-label">Stage</span>
            <select class="auth-input auth-select" formControlName="stageName">
              <option *ngFor="let stage of workflow.stages" [value]="stage.name">{{ stage.name }}</option>
            </select>
          </label>
        </div>

        <label class="auth-field">
          <span class="auth-label">Description</span>
          <textarea
            class="auth-input workflow-textarea compact-textarea"
            rows="3"
            formControlName="description"
            placeholder="Explain the deliverable, context, or expected handoff."
          ></textarea>
        </label>

        <div class="grid grid-3">
          <label class="auth-field">
            <span class="auth-label">Assignee</span>
            <select class="auth-input auth-select" formControlName="assignedTo">
              <option value="">Unassigned</option>
              <option *ngFor="let user of users" [value]="user._id">{{ user.name }} · {{ user.role }}</option>
            </select>
          </label>

          <label class="auth-field">
            <span class="auth-label">Priority</span>
            <select class="auth-input auth-select" formControlName="priority">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>

          <label class="auth-field">
            <span class="auth-label">Deadline</span>
            <input class="auth-input" type="date" formControlName="deadline" />
          </label>
        </div>

        <div class="task-create-actions">
          <button type="submit" class="primary-action task-submit-button" [disabled]="taskForm.invalid || isCreatingTask">
            {{ isCreatingTask ? 'Creating task...' : 'Create task' }}
          </button>
        </div>
      </form>

      <div class="empty-state" *ngIf="tasks.length === 0">
        <mat-icon>assignment</mat-icon>
        <strong>No tasks yet</strong>
        <p>Create the first task above to make this workflow operational.</p>
      </div>

      <div class="task-conversation-layout" *ngIf="tasks.length > 0">
        <div class="task-list-column">
          <div class="task-card task-card-interactive" *ngFor="let task of tasks" [class.task-card-active]="selectedTask?._id === task._id">
            <div class="task-card-header">
              <div class="row-stack">
                <strong>{{ task.title }}</strong>
                <div>{{ task.description || 'No task description provided yet.' }}</div>
              </div>
              <div class="task-chip-group">
                <span class="status-pill" [attr.data-status]="task.status">{{ taskStatusLabels[task.status] ?? task.status }}</span>
                <span class="status-pill">{{ task.priority | titlecase }} priority</span>
                <span class="status-pill status-pill-warn" *ngIf="isOverdue(task)">Overdue</span>
              </div>
            </div>

            <div class="task-facts">
              <span><strong>Owner:</strong> {{ resolveUserName(task.assignedTo) }}</span>
              <span><strong>Stage:</strong> {{ task.stageName }}</span>
              <span><strong>Due:</strong> {{ task.deadline ? (task.deadline | date: 'mediumDate' : 'UTC') : 'No deadline' }}</span>
            </div>

            <div class="grid grid-2 task-edit-grid" *ngIf="editingTaskIds.has(task._id)">
              <label class="auth-field">
                <span class="auth-label">Status</span>
                <select
                  class="auth-input auth-select"
                  [(ngModel)]="taskEdits[task._id].status"
                  [ngModelOptions]="{ standalone: true }"
                >
                  <option value="todo">To do</option>
                  <option value="in_progress">In progress</option>
                  <option value="done">Done</option>
                </select>
              </label>

              <label class="auth-field">
                <span class="auth-label">Priority</span>
                <select
                  class="auth-input auth-select"
                  [(ngModel)]="taskEdits[task._id].priority"
                  [ngModelOptions]="{ standalone: true }"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>

              <label class="auth-field">
                <span class="auth-label">Assignee</span>
                <select
                  class="auth-input auth-select"
                  [(ngModel)]="taskEdits[task._id].assignedTo"
                  [ngModelOptions]="{ standalone: true }"
                >
                  <option value="">Unassigned</option>
                  <option *ngFor="let user of users" [value]="user._id">{{ user.name }} · {{ user.role }}</option>
                </select>
              </label>

              <label class="auth-field">
                <span class="auth-label">Stage</span>
                <select
                  class="auth-input auth-select"
                  [(ngModel)]="taskEdits[task._id].stageName"
                  [ngModelOptions]="{ standalone: true }"
                >
                  <option *ngFor="let stage of workflow.stages" [value]="stage.name">{{ stage.name }}</option>
                </select>
              </label>

              <label class="auth-field">
                <span class="auth-label">Deadline</span>
                <input
                  class="auth-input"
                  type="date"
                  [(ngModel)]="taskEdits[task._id].deadline"
                  [ngModelOptions]="{ standalone: true }"
                />
              </label>
            </div>

            <div class="toolbar-actions">
              <button
                class="primary-action task-save-button"
                type="button"
                *ngIf="editingTaskIds.has(task._id)"
                (click)="saveTask(task)"
                [disabled]="savingTaskIds.has(task._id)"
              >
                {{ savingTaskIds.has(task._id) ? 'Saving...' : 'Save changes' }}
              </button>
              <button
                type="button"
                mat-stroked-button
                color="primary"
                [attr.aria-expanded]="editingTaskIds.has(task._id)"
                [attr.aria-label]="(editingTaskIds.has(task._id) ? 'Close editing ' : 'Edit ') + task.title"
                (click)="toggleEditing(task)"
              >
                {{ editingTaskIds.has(task._id) ? 'Close' : 'Edit' }}
              </button>
              <button type="button" mat-stroked-button color="primary" (click)="openConversation(task)">
                {{ selectedTask?._id === task._id ? 'Viewing chat' : 'Open chat' }}
              </button>
              <span class="unsaved-hint" role="status" *ngIf="hasUnsavedEdit(task)">Unsaved changes</span>
            </div>
          </div>
        </div>

        <aside #chatPanel tabindex="-1" aria-label="Task conversation" class="surface-card task-chat-panel" *ngIf="selectedTask; else selectTaskState">
          <div class="panel-heading">
            <div>
              <h3>{{ selectedTask.title }}</h3>
              <p>{{ selectedTask.description || 'Discuss blockers, updates, and decisions for this task here.' }}</p>
            </div>
            <button type="button" mat-button (click)="closeConversation()">Close</button>
          </div>

          <div class="task-chat-meta">
            <span class="status-pill" [attr.data-status]="selectedTask.status">{{ taskStatusLabels[selectedTask.status] ?? selectedTask.status }}</span>
            <span class="status-pill">{{ resolveUserName(taskEdits[selectedTask._id]?.assignedTo) }}</span>
          </div>

          <div class="task-meta-card">
            <div><strong>Created by:</strong> {{ taskCreatorName }}</div>
            <div><strong>Assigned to:</strong> {{ selectedTask ? resolveUserName(taskEdits[selectedTask._id]?.assignedTo) : 'Unassigned' }}</div>
            <div *ngIf="latestAssignmentSummary"><strong>Latest assignment:</strong> {{ latestAssignmentSummary }}</div>
          </div>

          <div #thread class="task-chat-thread" *ngIf="!commentsLoading; else commentsLoadingState">
            <div class="empty-state compact" *ngIf="selectedTaskComments.length === 0">
              <mat-icon>forum</mat-icon>
              <p>No conversation yet. Add the first update for this task.</p>
            </div>

            <div class="task-comment-item" *ngFor="let comment of selectedTaskComments">
              <div class="task-comment-avatar">{{ comment.authorName.charAt(0) }}</div>
              <div class="task-comment-body">
                <div class="task-comment-meta">
                  <strong>{{ comment.authorName }}</strong>
                  <span>{{ comment.authorRole || 'user' }}</span>
                  <small>{{ comment.createdAt | date: 'short' }}</small>
                </div>
                <div class="keep-lines">{{ comment.message }}</div>
              </div>
            </div>
          </div>

          <ng-template #commentsLoadingState>
            <app-loading-skeleton [height]="120"></app-loading-skeleton>
          </ng-template>

          <form class="form-grid task-comment-form" [formGroup]="commentForm" (ngSubmit)="postComment()">
            <label class="auth-field">
              <span class="auth-label">Comment</span>
              <textarea
                class="auth-input workflow-textarea compact-textarea"
                rows="4"
                formControlName="message"
                placeholder="Share context, an update, a blocker, or the next action."
              ></textarea>
            </label>
            <div class="toolbar-actions">
              <button type="submit" class="primary-action task-submit-button" [disabled]="commentForm.invalid || isPostingComment">
                {{ isPostingComment ? 'Posting...' : 'Post comment' }}
              </button>
            </div>
          </form>
        </aside>

        <ng-template #selectTaskState>
          <aside class="surface-card task-chat-panel task-chat-panel-empty">
            <div class="empty-state">
              <mat-icon>chat</mat-icon>
              <strong>Open a task conversation</strong>
              <p>Select any task to discuss updates, blockers, and decisions in one place.</p>
            </div>
          </aside>
        </ng-template>
      </div>
    </section>
  `
})
export class WorkflowDetailsComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly socket = inject(SocketService);
  private readonly authState = inject(AuthStateService);
  private readonly userDirectory = inject(UserDirectoryService);
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  @ViewChild("chatPanel") private chatPanel?: ElementRef<HTMLElement>;
  @ViewChild("thread") private thread?: ElementRef<HTMLElement>;
  private chatOpener: Element | null = null;

  workflow?: Workflow;
  tasks: Task[] = [];
  users: User[] = [];
  selectedTask?: Task;
  selectedTaskComments: TaskComment[] = [];
  selectedTaskActivities: ActivityItem[] = [];
  commentsLoading = false;
  activityLoading = false;
  isPostingComment = false;
  taskEdits: Record<string, TaskEdit> = {};
  savingTaskIds = new Set<string>();
  editingTaskIds = new Set<string>();
  isCreatingTask = false;
  showTaskForm = false;
  loadFailed = false;
  // Plain-English names for the rule values the backend can run (see backend/src/constants/automation.ts).
  readonly taskStatusLabels: Record<string, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

  readonly ruleLabels: Record<string, string> = {
    "task.completed": "When any task is completed",
    "stage.completed": "When every task in a stage is done",
    "workflow.tasks_completed": "When every task in the workflow is done",
    "notify.owner": "Notify the workflow owner",
    "notify.participants": "Notify everyone on the workflow",
    "workflow.complete": "Mark the workflow as completed"
  };

  readonly taskForm = this.fb.group({
    // At least 2 characters, not counting spaces around them (the server trims).
    title: ["", [Validators.required, Validators.pattern(/\S[\s\S]*\S/)]],
    description: [""],
    assignedTo: [""],
    stageName: ["", [Validators.required]],
    priority: ["medium" as Task["priority"], [Validators.required]],
    deadline: [""]
  });
  readonly commentForm = this.fb.group({
    message: ["", [Validators.required, Validators.pattern(/\S/)]]
  });

  get canManageWorkflow() {
    const user = this.authState.user;
    return user?.role === "admin" || (!!user && this.workflow?.createdBy === user._id);
  }

  ngOnInit() {
    const workflowId = this.route.snapshot.paramMap.get("id")!;
    this.socket.joinWorkflow(workflowId);

    forkJoin({
      details: this.api.get<{ workflow: Workflow; tasks: Task[] }>(`/workflows/${workflowId}`),
      users: this.userDirectory.list()
    }).subscribe({
      next: ({ details, users }) => {
        this.users = users;
        this.applyWorkflowResponse(details.workflow, details.tasks);
      },
      error: () => (this.loadFailed = true)
    });

    this.socket
      .on("task-updated")
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.load(workflowId));

    this.authState.roleChanged$.pipe(takeUntil(this.destroy$)).subscribe(() => this.load(workflowId));

    this.socket
      .on("workflow-created")
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.load(workflowId));

    this.socket
      .on<{ workflowId: string }>("workflow-updated")
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => {
        if (event.workflowId === workflowId) {
          this.load(workflowId);
        }
      });

    this.socket
      .on<{ workflowId: string }>("workflow-deleted")
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => {
        if (event.workflowId === workflowId) {
          this.tasks = []; // Nothing left to save, so leaving needs no question.
          this.router.navigateByUrl("/workflows");
          this.showMessage("This workflow was deleted.");
        }
      });

    this.socket
      .on<TaskComment>("task-comment-added")
      .pipe(takeUntil(this.destroy$))
      .subscribe((comment) => {
        if (this.selectedTask?._id === comment.taskId) {
          // Follow the chat, unless this user has scrolled up to read older messages.
          const list = this.thread?.nativeElement;
          const atEnd = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 40;
          this.selectedTaskComments = [...this.selectedTaskComments, comment];
          if (atEnd || comment.authorId === this.authState.user?._id) {
            this.showNewestComment();
          }
        }
      });
  }

  load(workflowId: string) {
    this.api.get<{ workflow: Workflow; tasks: Task[] }>(`/workflows/${workflowId}`).subscribe({
      next: (response) => {
        this.loadFailed = false;
        this.applyWorkflowResponse(response.workflow, response.tasks);
      },
      // The error interceptor already shows the message; this replaces the otherwise blank page.
      error: (error: HttpErrorResponse) => {
        this.loadFailed = true;
        if (error.status === 404) {
          // Deleted, or no longer visible to this person: nothing on the page can be used any more.
          this.workflow = undefined;
          this.tasks = [];
          this.selectedTask = undefined;
        }
      }
    });
  }

  createTask() {
    if (!this.workflow || this.taskForm.invalid) {
      this.taskForm.markAllAsTouched();
      return;
    }

    const workflowId = this.workflow._id;
    this.isCreatingTask = true;
    const raw = this.taskForm.getRawValue();
    this.api
      .post<Task>("/tasks", {
        workflowId,
        title: raw.title ?? "",
        description: raw.description ?? "",
        stageName: raw.stageName ?? this.workflow.stages[0]?.name ?? "Backlog",
        priority: raw.priority ?? "medium",
        ...(raw.assignedTo ? { assignedTo: raw.assignedTo } : {}),
        ...(raw.deadline ? { deadline: raw.deadline } : {})
      })
      .subscribe({
        next: () => {
          this.isCreatingTask = false;
          this.showTaskForm = false;
          this.showMessage("Task created.");
          this.taskForm.reset({
            title: "",
            description: "",
            assignedTo: "",
            stageName: this.workflow?.stages[0]?.name ?? "",
            priority: "medium",
            deadline: ""
          });
          this.load(workflowId);
        },
        error: () => {
          this.isCreatingTask = false;
        }
      });
  }

  saveTask(task: Task) {
    const edit = this.taskEdits[task._id];
    if (!edit) {
      return;
    }

    const workflowId = this.workflow?._id;
    if (!workflowId) {
      return;
    }

    this.savingTaskIds.add(task._id);
    this.api
      .patch<Task>(`/tasks/${task._id}`, {
        status: edit.status,
        priority: edit.priority,
        stageName: edit.stageName,
        // null (not undefined, which JSON drops) so that unassigning or clearing the deadline is actually saved.
        assignedTo: edit.assignedTo || null,
        deadline: edit.deadline || null
      })
      .subscribe({
        next: (saved) => {
          this.savingTaskIds.delete(task._id);
          this.editingTaskIds.delete(task._id);
          this.showMessage("Changes saved.");
          // The saved values are the new starting point, so the reload no longer sees them as unsaved edits.
          this.tasks = this.tasks.map((item) => (item._id === saved._id ? saved : item));
          this.load(workflowId);
        },
        error: () => {
          this.savingTaskIds.delete(task._id);
        }
      });
  }

  toggleEditing(task: Task) {
    if (!this.editingTaskIds.delete(task._id)) {
      this.editingTaskIds.add(task._id);
    }
  }

  hasUnsavedEdit(task: Task) {
    const saved = this.toEdit(task);
    return Object.entries(this.taskEdits[task._id] ?? {}).some(([field, value]) => value !== saved[field as keyof TaskEdit]);
  }

  /** Deadlines are whole days, stored as midnight UTC; the day itself is still in time. */
  isOverdue(task: Task) {
    const today = new Date();
    const localDay = new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    return !!task.deadline && task.status !== "done" && task.deadline.slice(0, 10) < localDay;
  }

  /** Route guard. After signing out there is nobody left to save for. */
  confirmLeave() {
    return !this.authState.token || !this.tasks.some((task) => this.hasUnsavedEdit(task)) || confirm("Leave without saving your task changes?");
  }

  @HostListener("window:beforeunload", ["$event"])
  warnBeforeUnload(event: BeforeUnloadEvent) {
    if (this.tasks.some((task) => this.hasUnsavedEdit(task))) {
      event.preventDefault();
    }
  }

  openConversation(task: Task) {
    this.selectedTask = task;
    this.commentForm.reset({ message: "" });
    this.loadComments(task._id);
    this.loadTaskActivity(task._id);
    // The panel comes after every task card in the page, so keyboard and screen reader users are taken to it.
    this.chatOpener = document.activeElement;
    setTimeout(() => this.chatPanel?.nativeElement.focus({ preventScroll: true }));
  }

  closeConversation() {
    this.selectedTask = undefined;
    this.selectedTaskComments = [];
    this.selectedTaskActivities = [];
    this.commentForm.reset({ message: "" });
    if (this.chatOpener instanceof HTMLElement) {
      this.chatOpener.focus({ preventScroll: true });
    }
  }

  postComment() {
    if (!this.selectedTask || this.commentForm.invalid) {
      this.commentForm.markAllAsTouched();
      return;
    }

    this.isPostingComment = true;
    this.api
      .post<TaskComment>(`/tasks/${this.selectedTask._id}/comments`, {
        message: this.commentForm.getRawValue().message ?? ""
      })
      .subscribe({
        next: () => {
          this.isPostingComment = false;
          this.commentForm.reset({ message: "" });
        },
        error: () => {
          this.isPostingComment = false;
        }
      });
  }

  updateWorkflowStatus(status: Workflow["status"]) {
    if (!this.workflow || !this.canManageWorkflow || status === this.workflow.status) {
      return;
    }

    this.api.patch<Workflow>(`/workflows/${this.workflow._id}`, { status }).subscribe((workflow) => {
      this.workflow = workflow;
    });
  }

  resolveUserName(userId?: string) {
    if (!userId) {
      return "Unassigned";
    }

    return this.users.find((user) => user._id === userId)?.name ?? "Unknown user";
  }

  get taskCreatorName() {
    if (!this.selectedTask?.createdBy) {
      return "AI system";
    }

    return this.resolveUserName(this.selectedTask.createdBy);
  }

  get latestAssignmentSummary() {
    const latestAssignment = this.selectedTaskActivities.find((activity) => activity.action === "TASK_ASSIGNED");
    if (!latestAssignment) {
      return "";
    }

    const actor = latestAssignment.metadata?.actorName ?? "Unknown user";
    const assignee = latestAssignment.metadata?.assignedToName ?? "Unknown user";
    return `${actor} assigned this task to ${assignee}`;
  }

  ngOnDestroy() {
    const workflowId = this.route.snapshot.paramMap.get("id");
    if (workflowId) {
      this.socket.leaveWorkflow(workflowId);
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadComments(taskId: string) {
    this.commentsLoading = true;
    this.api.get<TaskCommentsResponse>(`/tasks/${taskId}/comments`).subscribe({
      next: (response) => {
        this.selectedTaskComments = response.items;
        this.commentsLoading = false;
        this.showNewestComment();
      },
      error: () => {
        this.selectedTaskComments = [];
        this.commentsLoading = false;
      }
    });
  }

  private showMessage(message: string) {
    this.snackBar.open(message, "Dismiss", { duration: 3000 });
  }

  private showNewestComment() {
    // After Angular has drawn the new message.
    setTimeout(() => {
      const list = this.thread?.nativeElement;
      if (list) {
        list.scrollTop = list.scrollHeight;
      }
    });
  }

  private loadTaskActivity(taskId: string) {
    this.activityLoading = true;
    this.api
      .get<ActivityResponse>("/activity-logs", {
        entityType: "task",
        entityId: taskId,
        page: 1,
        limit: 10
      })
      .subscribe({
        next: (response) => {
          this.selectedTaskActivities = response.items;
          this.activityLoading = false;
        },
        error: () => {
          this.selectedTaskActivities = [];
          this.activityLoading = false;
        }
      });
  }

  /** The task as the server has it now, plus the fields this user changed on the card but has not saved yet. */
  private mergeUnsavedEdit(task: Task): TaskEdit {
    const latest = this.toEdit(task);
    const edit = this.taskEdits[task._id];
    const shown = this.tasks.find((item) => item._id === task._id);
    if (!edit || !shown) {
      return latest;
    }
    const before = this.toEdit(shown);
    const unsaved = Object.entries(edit).filter(([field, value]) => value !== before[field as keyof TaskEdit]);
    return { ...latest, ...Object.fromEntries(unsaved) };
  }

  private toEdit(task: Task): TaskEdit {
    return {
      status: task.status,
      priority: task.priority,
      assignedTo: task.assignedTo ?? "",
      stageName: task.stageName,
      deadline: task.deadline ? task.deadline.slice(0, 10) : ""
    };
  }

  private applyWorkflowResponse(workflow: Workflow, tasks: Task[]) {
    this.workflow = workflow;
    this.taskEdits = Object.fromEntries(tasks.map((task) => [task._id, this.mergeUnsavedEdit(task)]));
    this.tasks = tasks;

    if (this.selectedTask) {
      this.selectedTask = tasks.find((task) => task._id === this.selectedTask?._id);
      if (!this.selectedTask) {
        this.closeConversation();
      }
    }

    if (!this.taskForm.value.stageName) {
      this.taskForm.patchValue({ stageName: workflow.stages[0]?.name ?? "" });
    }
  }
}
