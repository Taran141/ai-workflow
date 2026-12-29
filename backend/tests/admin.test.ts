import { NotificationModel } from "../src/models/Notification";
import { UserModel } from "../src/models/User";
import { TestServer, TestUser, settleEvents, startTestServer, waitFor } from "./helpers/testServer";

/** What an admin sees and causes in work that belongs to others. Alice is the admin, Bob and Carol are members. */
describe("admins and other people's work", () => {
  let server: TestServer;
  let alice: TestUser;
  let bob: TestUser;
  let carol: TestUser;

  beforeAll(async () => {
    server = await startTestServer();
    alice = await server.register("Alice");
    bob = await server.register("Bob");
    carol = await server.register("Carol");
  });

  afterAll(async () => {
    await server.close();
  });

  const createWorkflow = async (owner: TestUser, title: string) =>
    (await server.as(owner.token).post("/workflows", { title, participants: [carol.id], stages: [{ name: "Todo", order: 1 }] })).body
      ._id as string;
  const titlesFor = async (user: TestUser, filter: Record<string, unknown> = {}) => {
    await settleEvents();
    return (await NotificationModel.find({ userId: user.id, channel: "IN_APP", ...filter })).map((item) => item.title);
  };
  const listen = async (user: TestUser) => {
    const socket = await server.connectSocket(user.token);
    const events: string[] = [];
    socket.onAny((event: string) => events.push(event));
    return events;
  };

  it("always keeps an admin, even when two remove each other at the same moment", async () => {
    const setRole = (by: TestUser, who: TestUser, role: string) => server.as(by.token).patch(`/users/${who.id}/role`, { role });
    for (let round = 0; round < 5; round++) {
      await UserModel.updateMany({ _id: { $in: [alice.id, bob.id] } }, { role: "admin" });
      await Promise.all([setRole(alice, bob, "user"), setRole(bob, alice, "user")]);
      expect(await UserModel.countDocuments({ role: "admin" })).toBeGreaterThan(0);
    }
    await UserModel.updateOne({ _id: alice.id }, { role: "admin" });
    await UserModel.updateOne({ _id: bob.id }, { role: "user" });
  });

  it("shows admins other people's workflows and meetings live, and nothing to outsiders", async () => {
    const dave = await server.register("Dave");
    const [adminEvents, outsiderEvents] = await Promise.all([listen(alice), listen(dave)]);

    const id = await createWorkflow(bob, "Bob's work");
    await waitFor(() => adminEvents.includes("workflow-created"));
    await server.as(bob.token).patch(`/workflows/${id}`, { status: "completed" });
    await waitFor(() => adminEvents.includes("workflow-updated"));
    await server.as(bob.token).delete(`/workflows/${id}`);
    await waitFor(() => adminEvents.includes("workflow-deleted"));

    const meeting = { title: "Bob and Carol", startsAt: new Date(Date.now() + 3_600_000).toISOString(), durationMinutes: 30 };
    await server.as(bob.token).post("/meetings", { ...meeting, attendees: [carol.id] });
    await waitFor(() => adminEvents.includes("meetings-updated"));

    await settleEvents();
    expect(outsiderEvents.filter((event) => event !== "notification-unread-count")).toEqual([]);
  });

  it("tells the members when someone else deletes their workflow", async () => {
    const id = await createWorkflow(bob, "Bob's budget");
    await server.as(alice.token).delete(`/workflows/${id}`);

    const deleted = { title: /deleted: Bob's budget/ };
    expect(await titlesFor(bob, deleted)).toHaveLength(1);
    expect(await titlesFor(carol, deleted)).toHaveLength(1);
    expect(await titlesFor(alice, deleted)).toEqual([]);
  });

  it("notifies once per assignment, and never about your own actions", async () => {
    const id = await createWorkflow(bob, "Quiet");
    const about = { "metadata.workflowId": id };
    expect(await titlesFor(bob, about)).toEqual([]);

    const assign = async (assignedTo: string) =>
      (await server.as(alice.token).post("/tasks", { title: "Job", workflowId: id, stageName: "Todo", assignedTo })).body._id as string;
    const taskId = await assign(bob.id);
    expect(await titlesFor(bob, about)).toEqual(["Task assigned: Job"]);

    await server.as(alice.token).patch(`/tasks/${taskId}`, { assignedTo: carol.id });
    await server.as(alice.token).patch(`/tasks/${taskId}`, { assignedTo: bob.id });
    expect(await titlesFor(bob, about)).toEqual(["Task assigned: Job", "Task reassigned by Alice: Job", "Task assigned: Job"]);

    await assign(alice.id);
    await server.as(alice.token).patch(`/workflows/${id}`, { status: "completed" });
    expect(await titlesFor(alice, about)).toEqual([]);
    expect(await titlesFor(bob, { ...about, type: "WORKFLOW_STATUS_UPDATED" })).toHaveLength(1);
  });

  it("tells the people in a task's conversation about a comment, once until they read it", async () => {
    const id = await createWorkflow(bob, "Talk");
    const task = await server.as(bob.token).post("/tasks", { title: "Contract", workflowId: id, stageName: "Todo", assignedTo: carol.id });
    const comment = (by: TestUser) => server.as(by.token).post(`/tasks/${task.body._id}/comments`, { message: "Needs your signature" });
    const about = { "metadata.workflowId": id, title: "New comment: Contract" };

    await comment(alice);
    expect(await titlesFor(bob, about)).toHaveLength(1); // made the task
    expect(await titlesFor(carol, about)).toHaveLength(1); // has to do it
    expect(await titlesFor(alice, about)).toEqual([]);

    await comment(alice);
    expect(await titlesFor(carol, about)).toHaveLength(1);
    await server.as(carol.token).get(`/tasks/${task.body._id}/comments`); // opening the conversation is reading it
    expect(await titlesFor(carol, { ...about, isRead: false })).toEqual([]);
    expect(await titlesFor(bob, { ...about, isRead: false })).toHaveLength(1);
    await comment(alice);
    expect(await titlesFor(carol, about)).toHaveLength(2);

    await comment(carol);
    expect(await titlesFor(carol, { ...about, isRead: false })).toEqual([]); // so is answering
    expect(await titlesFor(alice, about)).toHaveLength(1); // took part earlier

    await NotificationModel.deleteMany({ userId: carol.id });
    await server.as(bob.token).patch(`/workflows/${id}`, { participants: [] });
    await comment(alice);
    expect(await titlesFor(carol, about)).toEqual([]); // no longer a member
  });

  it("names the owner of each workflow in the list", async () => {
    await createWorkflow(bob, "Whose is this");
    const list = await server.as(alice.token).get("/workflows?search=whose");
    expect(list.body.items).toMatchObject([{ title: "Whose is this", ownerName: "Bob", createdBy: bob.id }]);
  });

  it("still tells people about a change that an automation rule made", async () => {
    const id = await createWorkflow(bob, "Automatic");
    await server.as(bob.token).patch(`/workflows/${id}`, {
      automationRules: [{ trigger: "workflow.tasks_completed", action: "workflow.complete" }]
    });
    const task = await server.as(bob.token).post("/tasks", { title: "Only one", workflowId: id, stageName: "Todo" });
    await server.as(bob.token).patch(`/tasks/${task.body._id}`, { status: "done" });
    expect(await titlesFor(bob, { "metadata.workflowId": id, type: "WORKFLOW_STATUS_UPDATED" })).toHaveLength(1);
  });
});
