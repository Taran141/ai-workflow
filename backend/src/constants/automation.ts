// The only rule parts the engine can run; AI output and API input are restricted to these.
export const automationTriggers = ["task.completed", "stage.completed", "workflow.tasks_completed"] as const;
export const automationActions = ["notify.owner", "notify.participants", "workflow.complete"] as const;

export type AutomationTrigger = (typeof automationTriggers)[number];
