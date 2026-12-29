import { AutomationTrigger } from "../constants/automation";
import { DomainEvents } from "../constants/events";
import { WorkflowDocument } from "../models/Workflow";
import { TaskRepository } from "../repositories/task.repository";
import { WorkflowRepository } from "../repositories/workflow.repository";
import { unique } from "../utils/text";
import { eventBus } from "./eventBus.service";
import { NotificationService } from "./notification.service";

/**
 * Runs a workflow's automation rules when one of its tasks is completed.
 * Called from the TASK_COMPLETED event handler, so it may be retried: notifications are keyed by event id
 * and completing the workflow is skipped once it is already completed.
 */
export class AutomationService {
  constructor(
    private readonly workflowRepository = new WorkflowRepository(),
    private readonly taskRepository = new TaskRepository(),
    private readonly notificationService = new NotificationService()
  ) {}

  async onTaskCompleted({ taskId, workflowId, actorId }: { taskId: string; workflowId: string; actorId?: string }, eventId: string) {
    const workflow = await this.workflowRepository.findById(workflowId);
    if (!workflow?.automationRules.length) return;

    const task = await this.taskRepository.findById(taskId);
    const [openInStage, openInWorkflow] = await Promise.all([
      task ? this.taskRepository.count({ workflowId, stageName: task.stageName, status: { $ne: "done" } }) : 1,
      this.taskRepository.count({ workflowId, status: { $ne: "done" } })
    ]);

    // Each trigger that fired, with the reason shown in its notification.
    const fired = new Map<AutomationTrigger, string>([["task.completed", `Task "${task?.title ?? "A task"}" was completed.`]]);
    if (task && openInStage === 0) fired.set("stage.completed", `All tasks in stage "${task.stageName}" are done.`);
    if (openInWorkflow === 0) fired.set("workflow.tasks_completed", "All tasks in this workflow are done.");

    const ownerId = workflow.createdBy.toString();
    for (const [index, rule] of workflow.automationRules.entries()) {
      const reason = fired.get(rule.trigger as AutomationTrigger);
      if (!reason) continue;

      if (rule.action === "workflow.complete") {
        if (workflow.status !== "completed") await this.setStatus(workflow, "completed", actorId);
        continue;
      }

      const recipients =
        rule.action === "notify.owner"
          ? [ownerId]
          : rule.action === "notify.participants"
            ? unique([ownerId, ...workflow.participants.map((participant) => participant.toString())])
            : [];
      await Promise.all(
        recipients.map((userId) =>
          this.notificationService.create({
            userId,
            title: `Automation: ${workflow.title}`,
            message: reason,
            type: "SYSTEM",
            channel: "IN_APP",
            metadata: { workflowId, trigger: rule.trigger, action: rule.action },
            dedupeKey: `${eventId}:rule:${index}:${userId}`
          })
        )
      );
    }
  }

  /** Call when a task is added or reopened: a completed workflow then has work left again. */
  async onWorkAdded(workflow: WorkflowDocument, actorId: string) {
    if (workflow.status === "completed") await this.setStatus(workflow, "active", actorId);
  }

  private async setStatus(workflow: WorkflowDocument, status: WorkflowDocument["status"], actorId?: string) {
    const workflowId = workflow._id.toString();
    const previous = await this.workflowRepository.changeStatus(workflowId, status);
    workflow.status = status;
    if (!previous) return; // Someone else's task finished it at the same moment and has announced it.
    eventBus.emit(DomainEvents.WORKFLOW_STATUS_UPDATED, {
      workflowId,
      actorId,
      title: workflow.title,
      status,
      previousStatus: previous.status,
      automatic: true, // The actor only finished or added a task, so they get told too.
      participants: previous.participants.map((participant) => participant.toString())
    });
  }
}
