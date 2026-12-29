import { Component, OnInit, inject } from "@angular/core";
import { EMPTY, catchError, map, skip, switchMap } from "rxjs";
import { ActivityItem } from "../../core/models/workflow.models";
import { ActivityStoreService } from "../../core/services/activity-store.service";
import { ApiService } from "../../core/services/api.service";
import { NotificationStoreService } from "../../core/services/notification-store.service";
import { SocketService } from "../../core/services/socket.service";
import { WorkflowStoreService } from "../../core/services/workflow-store.service";

@Component({
  selector: "app-dashboard",
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">Realtime Workflow Command Center</h1>
        <p class="page-subtitle">Track what needs attention, what is moving well, and where the next action should happen.</p>
      </div>
      <div class="status-pill status-pill-strong" role="status">
        <span class="status-dot" [class.status-dot-off]="(connected$ | async) === false"></span>
        {{ (connected$ | async) ? 'Live updates on' : 'Connecting...' }}
      </div>
    </div>

    <section class="grid grid-3 dashboard-metrics">
      <div class="surface-card metric-card metric-card-highlight">
        <div class="metric-label">Active workflows</div>
        <h2>{{ (activeCount$ | async) ?? '–' }}</h2>
        <p>Workflows you can see that still have the status Active.</p>
      </div>
      <a routerLink="/notifications" class="surface-card metric-card metric-card-link">
        <div class="metric-label">Unread notifications</div>
        <h2>{{ unreadCount$ | async }}</h2>
        <p>Fresh updates waiting for review or acknowledgement.</p>
      </a>
      <a routerLink="/activity" class="surface-card metric-card metric-card-link">
        <div class="metric-label">Live activity events</div>
        <h2>{{ (activities$ | async)?.length === 20 ? '20+' : (activities$ | async)?.length }}</h2>
        <p>Recent workflow and task activity captured in the log.</p>
      </a>
    </section>

    <section class="two-col-layout dashboard-layout">
      <div class="surface-card panel">
        <div class="panel-heading">
          <div>
            <h3>Recent Workflows</h3>
            <p>Open a workflow to inspect stages, automations, and downstream tasks.</p>
          </div>
          <a routerLink="/workflows" class="panel-link">View all</a>
        </div>
        <ng-container *ngIf="(loading$ | async) === false; else loadingState">
          <div class="empty-state" *ngIf="(workflows$ | async)?.length === 0">
            <mat-icon>account_tree</mat-icon>
            <strong>No workflows yet</strong>
            <p>Create your first workflow from the builder to populate this dashboard.</p>
          </div>
          <a class="workflow-row" *ngFor="let workflow of workflows$ | async" [routerLink]="['/workflows', workflow._id]">
            <div class="row-stack">
              <strong>{{ workflow.title }}</strong>
              <div>{{ workflow.description || 'No description yet.' }}</div>
            </div>
            <div class="status-pill" [attr.data-status]="workflow.status">{{ workflow.status | titlecase }}</div>
          </a>
        </ng-container>
        <ng-template #loadingState>
          <app-loading-skeleton [height]="80"></app-loading-skeleton>
        </ng-template>
      </div>

      <div class="surface-card panel">
        <div class="panel-heading">
          <div>
            <h3>Live Activity Feed</h3>
            <p>Use this stream to confirm what changed and when it changed.</p>
          </div>
        </div>
        <div class="empty-state compact" *ngIf="(activities$ | async)?.length === 0">
          <mat-icon>history</mat-icon>
          <p>Activity will appear here once workflows and tasks start changing.</p>
        </div>
        <div class="timeline-item activity-item" *ngFor="let activity of activities$ | async">
          <strong>{{ describeActivity(activity) }}</strong>
          <div>{{ describeActivityContext(activity) }}</div>
          <small>{{ activity.createdAt | date: 'short' }}</small>
        </div>
      </div>
    </section>
  `
})
export class DashboardComponent implements OnInit {
  private readonly workflowStore = inject(WorkflowStoreService);
  private readonly notificationStore = inject(NotificationStoreService);
  private readonly activityStore = inject(ActivityStoreService);

  private readonly api = inject(ApiService);
  readonly connected$ = inject(SocketService).connected$;

  readonly workflows$ = this.workflowStore.workflows$;
  // Counted by the server: the list holds one page, of every status. Skips the value the store still had.
  readonly activeCount$ = this.workflows$.pipe(
    skip(1),
    switchMap(() =>
      this.api.get<{ meta: { total: number } }>("/workflows", { status: "active", limit: 1 }).pipe(catchError(() => EMPTY))
    ),
    map(({ meta }) => meta.total)
  );
  readonly loading$ = this.workflowStore.loading$;
  readonly activities$ = this.activityStore.activities$;
  readonly unreadCount$ = this.notificationStore.unreadCount$;

  ngOnInit() {
    this.workflowStore.reset();
    this.notificationStore.loadUnreadCount();
    this.activityStore.load();
  }

  describeActivity(activity: ActivityItem) {
    const actor = activity.metadata?.actorName ?? "Someone";
    const actorRole = activity.metadata?.actorRole ? ` (${activity.metadata.actorRole})` : "";
    const workflowTitle = activity.metadata?.workflowTitle ?? "workflow";
    const taskTitle = activity.metadata?.taskTitle ?? "task";
    const assignee = activity.metadata?.assignedToName ?? "someone";

    switch (activity.action) {
      case "WORKFLOW_CREATED":
        return `${actor}${actorRole} created workflow "${workflowTitle}"`;
      case "AI_WORKFLOW_GENERATED":
        return `${actor}${actorRole} generated workflow "${workflowTitle}" with AI`;
      case "WORKFLOW_STATUS_UPDATED":
        return `${actor}${actorRole} updated workflow "${workflowTitle}"`;
      case "TASK_CREATED":
        return `${actor}${actorRole} created task "${taskTitle}"`;
      case "TASK_ASSIGNED":
        return `${actor}${actorRole} assigned task "${taskTitle}" to ${assignee}`;
      case "TASK_COMPLETED":
        return `${actor}${actorRole} completed task "${taskTitle}"`;
      case "TASK_DELETED":
        return `${actor}${actorRole} deleted task "${taskTitle}"`;
      case "WORKFLOW_DELETED":
        return `${actor}${actorRole} deleted workflow "${workflowTitle}"`;
      case "USER_ROLE_UPDATED":
        return `${actor}${actorRole} changed the role of ${activity.metadata?.userName ?? "someone"}`;
      default:
        return activity.action;
    }
  }

  describeActivityContext(activity: ActivityItem) {
    if (activity.action === "WORKFLOW_STATUS_UPDATED") {
      const previousStatus = activity.metadata?.previousStatus ?? "unknown";
      const status = activity.metadata?.status ?? "unknown";
      return `${previousStatus} to ${status}`;
    }

    if (activity.action === "USER_ROLE_UPDATED") {
      return `${activity.metadata?.previousRole ?? "unknown"} to ${activity.metadata?.role ?? "unknown"}`;
    }

    if (activity.action === "TASK_CREATED" && activity.metadata?.assignedToName) {
      const assignedRole = activity.metadata.assignedToRole ? ` (${activity.metadata.assignedToRole})` : "";
      return `Assigned to ${activity.metadata.assignedToName}${assignedRole}`;
    }

    if (activity.action === "TASK_ASSIGNED") {
      const assignedTo = activity.metadata?.assignedToName ?? "someone";
      const previousAssignedTo = activity.metadata?.previousAssignedToName;
      if (previousAssignedTo) {
        return `Reassigned from ${previousAssignedTo} to ${assignedTo}`;
      }
      return `Assigned to ${assignedTo}`;
    }

    return activity.metadata?.workflowTitle
      ? `${activity.entityType} | ${activity.metadata.workflowTitle}`
      : activity.entityType;
  }
}
