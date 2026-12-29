import { ActivityLogModel } from "../src/models/ActivityLog";
import { NotificationModel } from "../src/models/Notification";
import { TestServer, TestUser, settleEvents, startTestServer } from "./helpers/testServer";

describe("data stays consistent", () => {
  let server: TestServer;
  let admin: TestUser;
  let owner: TestUser;
  let member: TestUser;
  let outsider: TestUser;

  beforeAll(async () => {
    server = await startTestServer();
    admin = await server.register("Admin");
    owner = await server.register("Owner");
    member = await server.register("Member");
    outsider = await server.register("Outsider");
  });

  afterAll(async () => {
    await server.close();
  });

  const createWorkflow = async (title: string) =>
    (
      await server.as(owner.token).post("/workflows", {
        title,
        participants: [member.id],
        stages: [
          { name: "Todo", order: 1 },
          { name: "Check", order: 2 }
        ]
      })
    ).body._id as string;
  const createTask = async (workflowId: string, title: string) =>
    (await server.as(owner.token).post("/tasks", { title, workflowId, stageName: "Todo", assignedTo: member.id })).body._id as string;

  it("announces a completion once, however many requests arrive together", async () => {
    const workflowId = await createWorkflow("Rush");
    await server.as(owner.token).patch(`/workflows/${workflowId}`, {
      automationRules: [{ trigger: "workflow.tasks_completed", action: "workflow.complete" }]
    });
    const taskIds = await Promise.all(["One", "Two", "Three"].map((title) => createTask(workflowId, title)));
    await settleEvents();

    await Promise.all(
      [...taskIds, ...taskIds, ...taskIds].map((id) => server.as(owner.token).patch(`/tasks/${id}`, { status: "done" }))
    );
    await settleEvents();

    expect(await ActivityLogModel.countDocuments({ action: "TASK_COMPLETED", "metadata.workflowId": workflowId })).toBe(3);
    expect(
      await NotificationModel.countDocuments({ userId: member.id, type: "WORKFLOW_STATUS_UPDATED", "metadata.workflowId": workflowId })
    ).toBe(1);
  });

  it("keeps stages that still have tasks, and refuses duplicate names", async () => {
    const workflowId = await createWorkflow("Stages");
    await createTask(workflowId, "In todo");
    const setStages = (...names: string[]) =>
      server.as(owner.token).patch(`/workflows/${workflowId}`, { stages: names.map((name, index) => ({ name, order: index + 1 })) });

    const inUse = await setStages("Check");
    expect(inUse.status).toBe(400);
    expect(inUse.body.message).toContain('"Todo"');
    expect((await setStages("Todo", "todo ")).status).toBe(400);
    expect((await setStages("Todo", "New")).status).toBe(200);
  });

  it("unassigns someone who is removed from the workflow", async () => {
    const workflowId = await createWorkflow("Removal");
    const taskId = await createTask(workflowId, "Member's task");
    expect((await server.as(owner.token).patch(`/workflows/${workflowId}`, { participants: [] })).status).toBe(200);

    const { tasks } = (await server.as(owner.token).get(`/workflows/${workflowId}`)).body;
    expect(tasks.find((task: { _id: string }) => task._id === taskId).assignedTo).toBeUndefined();
  });

  it("keeps a deleted workflow's history for its members only", async () => {
    const workflowId = await createWorkflow("Short lived");
    await createTask(workflowId, "Some work");
    await settleEvents();
    await server.as(owner.token).delete(`/workflows/${workflowId}`);
    await settleEvents();

    const history = async (user: TestUser) =>
      (await server.as(user.token).get("/activity-logs?search=short lived&limit=100")).body.items as Array<Record<string, unknown>>;
    const seen = await history(member);
    expect(seen.map((item) => item.action).sort()).toEqual(["TASK_CREATED", "WORKFLOW_CREATED", "WORKFLOW_DELETED"]);
    expect(seen[0]).not.toHaveProperty("audience");
    expect(await history(outsider)).toEqual([]);
  });

  it("finds activity by task title or person, treating the text literally", async () => {
    const workflowId = await createWorkflow("Searchable");
    await createTask(workflowId, "Order (blue) chairs");
    await settleEvents();
    const actions = async (search: string) =>
      (await server.as(member.token).get(`/activity-logs?limit=100&search=${encodeURIComponent(search)}`)).body.items.length as number;

    expect(await actions("(BLUE) chairs")).toBe(1);
    expect(await actions("owner")).toBeGreaterThan(1);
    expect(await actions(".*")).toBe(0);
  });

  it("logs role changes for admins", async () => {
    await server.as(admin.token).patch(`/users/${outsider.id}/role`, { role: "admin" });
    await server.as(admin.token).patch(`/users/${outsider.id}/role`, { role: "admin" }); // no change, no entry
    await server.as(admin.token).patch(`/users/${outsider.id}/role`, { role: "user" });
    await settleEvents();

    const logged = async (user: TestUser) => (await server.as(user.token).get("/activity-logs?entityType=user")).body.items;
    expect((await logged(admin)).map((item: { metadata: { role: string } }) => item.metadata.role)).toEqual(["user", "admin"]);
    expect(await logged(member)).toEqual([]);
  });

  it("lists as unread only what counts as unread", async () => {
    await NotificationModel.create({ userId: member.id, title: "Mail", message: "Mail", channel: "EMAIL", status: "SENT" });
    const unread = (await server.as(member.token).get("/notifications?isRead=false&limit=100")).body.items as Array<{ channel: string }>;
    expect(unread.length).toBeGreaterThan(0);
    expect(unread.every((item) => item.channel === "IN_APP")).toBe(true);
  });

  it("names the field that is wrong", async () => {
    const res = await server.as(owner.token).post("/workflows", { title: "   " });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/title/i);
  });
});
