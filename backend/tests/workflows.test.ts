import { Types } from "mongoose";
import { NotificationModel } from "../src/models/Notification";
import { TaskModel } from "../src/models/Task";
import { TaskCommentModel } from "../src/models/TaskComment";
import { WorkflowModel } from "../src/models/Workflow";
import { TaskRepository } from "../src/repositories/task.repository";
import { WorkflowService } from "../src/services/workflow.service";
import { TestServer, TestUser, settleEvents, startTestServer } from "./helpers/testServer";

describe("workflows and tasks", () => {
  let server: TestServer;
  let owner: TestUser;
  let member: TestUser;

  beforeAll(async () => {
    server = await startTestServer();
    await server.register("Admin");
    owner = await server.register("Owner");
    member = await server.register("Member");
  });

  afterAll(async () => {
    await server.close();
  });

  const createWorkflow = async (title: string) => {
    const res = await server.as(owner.token).post("/workflows", {
      title,
      stages: [
        { name: "Todo", order: 1 },
        { name: "Done", order: 2 }
      ]
    });
    expect(res.status).toBe(201);
    return res.body._id as string;
  };

  describe("AI generation", () => {
    it("creates a workflow with tasks (template fallback when no AI key is set)", async () => {
      const res = await server.as(owner.token).post("/workflows/generate", { prompt: "Create employee onboarding workflow" });
      expect(res.status).toBe(201);

      const tasks = await server.as(owner.token).get(`/tasks?workflowId=${res.body._id}&limit=100`);
      expect(tasks.body.items.length).toBeGreaterThan(0);
      expect(tasks.body.items.every((task: { priority: string }) => ["low", "medium", "high"].includes(task.priority))).toBe(true);
    });

    it("removes the workflow again if its tasks cannot be saved", async () => {
      const failingTasks = Object.assign(new TaskRepository(), {
        createMany: async () => {
          throw new Error("insert failed");
        }
      });
      const service = new WorkflowService(undefined, failingTasks);
      const prompt = "Create rollback test workflow";

      await expect(service.generateFromPrompt(prompt, new Types.ObjectId().toString())).rejects.toThrow("insert failed");
      expect(await WorkflowModel.countDocuments({ prompt })).toBe(0);
    });

    it("rejects prompts that are too short or too long", async () => {
      expect((await server.as(owner.token).post("/workflows/generate", { prompt: "hi" })).status).toBe(400);
      expect((await server.as(owner.token).post("/workflows/generate", { prompt: "x".repeat(4001) })).status).toBe(400);
    });
  });

  describe("tasks", () => {
    let workflowId: string;

    beforeAll(async () => {
      workflowId = await createWorkflow("Task rules");
    });

    it("rejects a stage the workflow does not have", async () => {
      const res = await server.as(owner.token).post("/tasks", { title: "Bad stage", workflowId, stageName: "Nope" });
      expect(res.status).toBe(400);
    });

    it("rejects an assignee that does not exist", async () => {
      const res = await server.as(owner.token).post("/tasks", {
        title: "Ghost assignee",
        workflowId,
        stageName: "Todo",
        assignedTo: new Types.ObjectId().toString()
      });
      expect(res.status).toBe(400);
    });

    it("can be unassigned and have its deadline cleared", async () => {
      const created = await server.as(owner.token).post("/tasks", {
        title: "Clear me",
        workflowId,
        stageName: "Todo",
        assignedTo: member.id,
        deadline: "2030-01-01"
      });
      expect(created.body).toMatchObject({ assignedTo: member.id });
      expect(created.body.deadline).toBeTruthy();

      const cleared = await server.as(owner.token).patch(`/tasks/${created.body._id}`, { assignedTo: null, deadline: null });
      expect(cleared.status).toBe(200);
      expect(cleared.body.assignedTo).toBeFalsy();
      expect(cleared.body.deadline).toBeFalsy();
    });

    it("deletes a task together with its comments", async () => {
      const task = await server.as(owner.token).post("/tasks", { title: "Short lived", workflowId, stageName: "Todo" });
      await server.as(owner.token).post(`/tasks/${task.body._id}/comments`, { message: "note" });

      expect((await server.as(owner.token).delete(`/tasks/${task.body._id}`)).status).toBe(204);
      expect(await TaskCommentModel.countDocuments({ taskId: task.body._id })).toBe(0);
    });
  });

  describe("deleting a workflow", () => {
    it("removes its tasks, comments and notifications and updates unread counts", async () => {
      const workflowId = await createWorkflow("Cascade");
      const task = await server.as(owner.token).post("/tasks", {
        title: "Cascade task",
        workflowId,
        stageName: "Todo",
        assignedTo: member.id
      });
      await server.as(owner.token).post(`/tasks/${task.body._id}/comments`, { message: "note" });
      await settleEvents();

      const unreadBefore = (await server.as(member.token).get("/notifications/unread-count")).body.unreadCount;
      expect(unreadBefore).toBeGreaterThan(0);

      expect((await server.as(owner.token).delete(`/workflows/${workflowId}`)).status).toBe(204);
      await settleEvents();

      expect(await WorkflowModel.countDocuments({ _id: workflowId })).toBe(0);
      expect(await TaskModel.countDocuments({ workflowId })).toBe(0);
      expect(await TaskCommentModel.countDocuments({ workflowId })).toBe(0);

      const notifications = await server.as(member.token).get("/notifications?limit=100");
      expect(notifications.body.items.every((item: { metadata?: { workflowId?: string } }) => item.metadata?.workflowId !== workflowId)).toBe(true);
      const unreadAfter = (await server.as(member.token).get("/notifications/unread-count")).body.unreadCount;
      expect(unreadAfter).toBe(
        notifications.body.items.filter((item: { channel: string; isRead: boolean }) => item.channel === "IN_APP" && !item.isRead).length
      );
      // Everything about the workflow is gone, except the news that it was deleted.
      const titles = notifications.body.items.map((item: { title: string }) => item.title);
      expect(titles.filter((title: string) => title.includes("Cascade"))).toEqual(["Workflow deleted: Cascade"]);
    });
  });

  describe("search and input handling", () => {
    it("treats search text literally", async () => {
      await createWorkflow("Literal (a+)+ title");
      const evil = await server.as(owner.token).get(`/workflows?search=${encodeURIComponent("(a+)+$[")}`);
      expect(evil.status).toBe(200);
      const literal = await server.as(owner.token).get(`/workflows?search=${encodeURIComponent("(a+)+")}`);
      expect(literal.body.items.map((workflow: { title: string }) => workflow.title)).toEqual(["Literal (a+)+ title"]);
    });

    it("only allows whitelisted sort fields", async () => {
      expect((await server.as(owner.token).get("/workflows?sortBy=password")).status).toBe(400);
      expect((await server.as(owner.token).get("/workflows?sortBy=title&sortOrder=asc")).status).toBe(200);
    });

    it("returns 400 for malformed ids and JSON", async () => {
      expect((await server.as(owner.token).get("/workflows/123")).status).toBe(400);
      expect((await server.as(owner.token).delete("/tasks/xyz")).status).toBe(400);
      const malformed = await server
        .as(owner.token)
        .post("/workflows")
        .set("Content-Type", "application/json")
        .send("{bad json");
      expect(malformed.status).toBe(400);
    });
  });

  describe("automation rules", () => {
    it("rejects rules the engine cannot run", async () => {
      const workflowId = await createWorkflow("Bad rules");
      const res = await server
        .as(owner.token)
        .patch(`/workflows/${workflowId}`, { automationRules: [{ trigger: "documents.verified", action: "notify.owner" }] });
      expect(res.status).toBe(400);
    });

    it("notifies on stage completion and completes the workflow when every task is done", async () => {
      const workflowId = await createWorkflow("Automated");
      const setup = await server.as(owner.token).patch(`/workflows/${workflowId}`, {
        participants: [member.id],
        automationRules: [
          { trigger: "stage.completed", action: "notify.owner" },
          { trigger: "workflow.tasks_completed", action: "workflow.complete" }
        ]
      });
      expect(setup.status).toBe(200);

      const createTask = async (title: string, stageName: string) =>
        (await server.as(owner.token).post("/tasks", { title, workflowId, stageName })).body._id as string;
      const first = await createTask("First", "Todo");
      const second = await createTask("Second", "Done");
      await settleEvents();

      expect((await server.as(member.token).patch(`/tasks/${first}`, { status: "done" })).status).toBe(200);
      await settleEvents();

      const ruleNotes = await NotificationModel.find({ userId: owner.id, type: "SYSTEM", "metadata.workflowId": workflowId });
      expect(ruleNotes.map((note) => note.message)).toEqual(['All tasks in stage "Todo" are done.']);
      expect((await WorkflowModel.findById(workflowId))?.status).toBe("active");

      expect((await server.as(member.token).patch(`/tasks/${second}`, { status: "done" })).status).toBe(200);
      await settleEvents();

      expect((await WorkflowModel.findById(workflowId))?.status).toBe("completed");
    });
  });

  it("reopens a completed workflow when a task is reopened or added, but not for other task edits", async () => {
    const workflowId = await createWorkflow("Reopened");
    const post = (title: string) => server.as(owner.token).post("/tasks", { title, workflowId, stageName: "Todo" });
    const patchTask = (id: string, data: object) => server.as(owner.token).patch(`/tasks/${id}`, data);
    const complete = () => server.as(owner.token).patch(`/workflows/${workflowId}`, { status: "completed" });
    const status = async () => (await WorkflowModel.findById(workflowId))?.status;

    const taskId = (await post("First")).body._id as string;
    await patchTask(taskId, { status: "done" });
    await complete();

    await patchTask(taskId, { priority: "high" });
    expect(await status()).toBe("completed");

    await patchTask(taskId, { status: "todo" });
    expect(await status()).toBe("active");

    await complete();
    await post("Second");
    expect(await status()).toBe("active");
    await settleEvents();
  });
});
