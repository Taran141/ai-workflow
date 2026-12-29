import { TestServer, TestUser, settleEvents, startTestServer } from "./helpers/testServer";

/**
 * Roles used throughout:
 * - alice: workspace admin (first account)
 * - bob:   owner of the workflow under test
 * - carol: outsider at first, later assigned a task (becomes a participant)
 * - dave:  outsider throughout
 */
describe("access control", () => {
  let server: TestServer;
  let alice: TestUser;
  let bob: TestUser;
  let carol: TestUser;
  let dave: TestUser;
  let workflowId: string;
  let taskId: string;

  beforeAll(async () => {
    server = await startTestServer();
    alice = await server.register("Alice");
    bob = await server.register("Bob");
    carol = await server.register("Carol");
    dave = await server.register("Dave");

    const workflow = await server.as(bob.token).post("/workflows", {
      title: "Bob onboarding",
      stages: [
        { name: "Todo", order: 1 },
        { name: "Done", order: 2 }
      ]
    });
    workflowId = workflow.body._id;
    const task = await server.as(bob.token).post("/tasks", { title: "Collect docs", workflowId, stageName: "Todo" });
    taskId = task.body._id;
  });

  afterAll(async () => {
    await server.close();
  });

  describe("outsiders", () => {
    it("cannot read, change or delete someone else's workflow", async () => {
      expect((await server.as(carol.token).get(`/workflows/${workflowId}`)).status).toBe(404);
      expect((await server.as(carol.token).patch(`/workflows/${workflowId}`, { status: "completed" })).status).toBe(404);
      expect((await server.as(carol.token).delete(`/workflows/${workflowId}`)).status).toBe(404);
    });

    it("do not see it in their workflow list", async () => {
      const res = await server.as(carol.token).get("/workflows");
      expect(res.body.items.map((workflow: { _id: string }) => workflow._id)).not.toContain(workflowId);
    });

    it("cannot list, create, change or delete its tasks", async () => {
      expect((await server.as(carol.token).get(`/tasks?workflowId=${workflowId}`)).status).toBe(404);
      expect((await server.as(carol.token).post("/tasks", { title: "Sneaky", workflowId, stageName: "Todo" })).status).toBe(404);
      expect((await server.as(carol.token).patch(`/tasks/${taskId}`, { status: "done" })).status).toBe(404);
      expect((await server.as(carol.token).delete(`/tasks/${taskId}`)).status).toBe(404);

      const allTasks = await server.as(carol.token).get("/tasks");
      expect(allTasks.body.items).toHaveLength(0);
    });

    it("cannot read or post comments on its tasks", async () => {
      expect((await server.as(carol.token).get(`/tasks/${taskId}/comments`)).status).toBe(404);
      expect((await server.as(carol.token).post(`/tasks/${taskId}/comments`, { message: "hi" })).status).toBe(404);
    });

    it("do not see its activity", async () => {
      await settleEvents();
      const res = await server.as(dave.token).get("/activity-logs");
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(0);
    });
  });

  describe("admins", () => {
    it("can see every workflow", async () => {
      expect((await server.as(alice.token).get(`/workflows/${workflowId}`)).status).toBe(200);
      const list = await server.as(alice.token).get("/workflows");
      expect(list.body.items.map((workflow: { _id: string }) => workflow._id)).toContain(workflowId);
    });
  });

  describe("mass assignment", () => {
    it("ignores createdBy when creating a workflow", async () => {
      const res = await server.as(bob.token).post("/workflows", { title: "Spoofed owner", createdBy: carol.id });
      expect(res.status).toBe(201);
      expect(res.body.createdBy).toBe(bob.id);
    });

    it("ignores workflowId and createdBy when updating a task", async () => {
      const otherWorkflow = await server.as(carol.token).post("/workflows", { title: "Carol private" });
      const res = await server.as(bob.token).patch(`/tasks/${taskId}`, {
        title: "Collect documents",
        workflowId: otherWorkflow.body._id,
        createdBy: carol.id
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ title: "Collect documents", workflowId, createdBy: bob.id });
    });

    it("ignores createdBy when updating a workflow and validates the rest", async () => {
      const res = await server.as(bob.token).patch(`/workflows/${workflowId}`, { createdBy: carol.id, title: "Bob onboarding v2" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ createdBy: bob.id, title: "Bob onboarding v2" });

      expect((await server.as(bob.token).patch(`/workflows/${workflowId}`, { status: "bogus" })).status).toBe(400);
      expect(
        (await server.as(bob.token).patch(`/workflows/${workflowId}`, { participants: ["aaaaaaaaaaaaaaaaaaaaaaaa"] })).status
      ).toBe(400);
    });
  });

  describe("participants", () => {
    beforeAll(async () => {
      const res = await server.as(bob.token).patch(`/tasks/${taskId}`, { assignedTo: carol.id });
      expect(res.status).toBe(200);
      await settleEvents();
    });

    it("become participants when assigned a task", async () => {
      expect((await server.as(carol.token).get(`/workflows/${workflowId}`)).status).toBe(200);
      expect((await server.as(carol.token).post(`/tasks/${taskId}/comments`, { message: "On it" })).status).toBe(201);
    });

    it("see the workflow's activity", async () => {
      const res = await server.as(carol.token).get("/activity-logs");
      expect(res.body.items.some((item: { metadata?: { workflowId?: string } }) => item.metadata?.workflowId === workflowId)).toBe(true);
    });

    it("get exactly one in-app notification for the assignment", async () => {
      const res = await server.as(carol.token).get("/notifications?channel=IN_APP&type=TASK_ASSIGNED");
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).not.toHaveProperty("dedupeKey");
    });

    it("cannot change the workflow's status or delete it", async () => {
      expect((await server.as(carol.token).patch(`/workflows/${workflowId}`, { status: "completed" })).status).toBe(403);
      expect((await server.as(carol.token).delete(`/workflows/${workflowId}`)).status).toBe(403);
    });

    it("cannot delete a task someone else created", async () => {
      expect((await server.as(carol.token).delete(`/tasks/${taskId}`)).status).toBe(403);
    });

    it("cannot read or delete someone else's notifications", async () => {
      const carolNotifications = await server.as(carol.token).get("/notifications");
      const notificationId = carolNotifications.body.items[0]._id;
      expect((await server.as(dave.token).patch(`/notifications/${notificationId}/read`)).status).toBe(404);
      expect((await server.as(dave.token).delete(`/notifications/${notificationId}`)).status).toBe(404);
    });
  });

  describe("user directory and roles", () => {
    it("hides other people's contact details from non-admins", async () => {
      const res = await server.as(carol.token).get("/users");
      const others = res.body.items.filter((user: { _id: string }) => user._id !== carol.id);
      const self = res.body.items.find((user: { _id: string }) => user._id === carol.id);
      expect(others.length).toBeGreaterThan(0);
      expect(others.every((user: object) => !("phone" in user) && !("email" in user))).toBe(true);
      expect(self.phone).toBeTruthy();
      expect(self.email).toBeTruthy();
    });

    it("shows contact details to admins and never passwords", async () => {
      const res = await server.as(alice.token).get("/users");
      expect(res.body.items.every((user: { phone?: string; email?: string }) => Boolean(user.phone && user.email))).toBe(true);
      expect(res.body.items.every((user: object) => !("password" in user))).toBe(true);
    });

    it("only lets admins change roles, and never their own", async () => {
      expect((await server.as(carol.token).patch(`/users/${dave.id}/role`, { role: "admin" })).status).toBe(403);
      expect((await server.as(alice.token).patch(`/users/${alice.id}/role`, { role: "user" })).status).toBe(400);
      expect((await server.as(alice.token).patch(`/users/${dave.id}/role`, { role: "superuser" })).status).toBe(400);
    });
  });
});
