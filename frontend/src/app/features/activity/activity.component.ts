import { Component, OnInit, inject } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Subject, debounceTime } from "rxjs";
import { ActivityItem } from "../../core/models/workflow.models";
import { ActivityStoreService } from "../../core/services/activity-store.service";

@Component({
  selector: "app-activity",
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">Activity Logs</h1>
        <p class="page-subtitle">Filter the audit trail when you need to inspect one workflow, one task, or one type of event.</p>
      </div>
    </div>

    <div class="surface-card panel">
      <div class="panel-heading">
        <div>
          <h3>Audit stream</h3>
          <p>Use entity filters to narrow the feed instead of scanning the whole workspace timeline.</p>
        </div>
      </div>

      <div class="toolbar-actions workflow-filter-bar">
        <label class="auth-field compact-field">
          <span class="auth-label">Entity type</span>
          <select class="auth-input auth-select" (change)="applyEntityType($any($event.target).value)">
            <option value="">All</option>
            <option value="workflow">Workflow</option>
            <option value="task">Task</option>
            <option value="user">Person</option>
          </select>
        </label>
        <label class="auth-field search-input workflow-search-field">
          <span class="auth-label">Search</span>
          <input class="auth-input" type="text" placeholder="Workflow, task or person" (input)="search$.next($any($event.target).value)" />
        </label>
      </div>

      <div class="empty-state" *ngIf="(activities$ | async)?.length === 0">
        <mat-icon>history</mat-icon>
        <strong>No activity to show</strong>
        <p>Nothing has been logged yet, or nothing matches your search.</p>
      </div>

      <div class="timeline-item activity-item" *ngFor="let item of activities$ | async">
        <div class="activity-title">
          <strong>{{ describeActivity(item) }}</strong>
          <span class="status-pill" [attr.data-status]="item.entityType">{{ item.entityType }}</span>
        </div>
        <div>{{ describeActivityContext(item) }}</div>
        <small>{{ item.createdAt | date: 'medium' }}</small>
      </div>
      <button *ngIf="hasOlder$ | async" type="button" mat-stroked-button color="primary" (click)="loadOlder()">Show older</button>
    </div>
  `
})
export class ActivityComponent implements OnInit {
  private readonly activityStore = inject(ActivityStoreService);
  readonly activities$ = this.activityStore.activities$;
  readonly hasOlder$ = this.activityStore.hasOlder$;
  readonly search$ = new Subject<string>();

  constructor() {
    this.search$
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe((search) => this.activityStore.load({ search: search.trim() || undefined }));
  }

  ngOnInit() {
    this.activityStore.load();
  }

  loadOlder() {
    this.activityStore.loadOlder();
  }

  applyEntityType(entityType: string) {
    this.activityStore.load({ entityType: entityType || undefined });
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
      const base = previousAssignedTo ? `Reassigned from ${previousAssignedTo} to ${assignedTo}` : `Assigned to ${assignedTo}`;
      return activity.metadata?.workflowTitle ? `${base} in "${activity.metadata.workflowTitle}"` : base;
    }

    return activity.metadata?.workflowTitle
      ? `${activity.entityType} / ${activity.metadata.workflowTitle}`
      : `${activity.entityType} / ${activity.entityId}`;
  }
}
