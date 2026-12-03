import { Socket } from "socket.io-client";
import { TestServer, TestUser, sleep, startTestServer } from "./helpers/testServer";

const record = (socket: Socket, events: string[]) => {
  const received: Array<{ event: string; payload: unknown }> = [];
  events.forEach((event) => socket.on(event, (payload: unknown) => received.push({ event, payload })));
  return received;
};

describe("socket.io", () => {
  let server: TestServer;
  let admin: TestUser;
  let owner: TestUser;
  let outsider: TestUser;
  let workflowId: string;
  let taskId: string;

  beforeAll(async () => {
    server = await startTestServer();
    admin = await server.register("Admin");
    owner = await server.register("Owner");
    outsider = await server.register("Outsider");
    const workflow = await server.as(owner.token).post("/workflows", { title: "Live workflow" });
    workflowId = workflow.body._id;
    const task = await server.as(owner.token).post("/tasks", { title: "Live task", workflowId, stageName: "Backlog" });
    taskId = task.body._id;
  });

  afterAll(async () => {
    await server.close();
  });

  it("rejects connections without a valid token", async () => {
    await expect(server.connectSocket("not-a-jwt")).rejects.toThrow("Unauthorized");
  });

  it("sends the unread count on connect", async () => {
    const socket = await server.connectSocket(owner.token);
    const payload = await new Promise((resolve) => socket.once("notification-unread-count", resolve));
    expect(payload).toEqual({ unreadCount: expect.any(Number) });
  });

  it("only delivers workflow events to people allowed to see the workflow", async () => {
    const ownerSocket = await server.connectSocket(owner.token);
    const outsiderSocket = await server.connectSocket(outsider.token);
    const adminSocket = await server.connectSocket(admin.token);
    const events = ["task-updated", "activity-added"];
    const ownerEvents = record(ownerSocket, events);
    const outsiderEvents = record(outsiderSocket, events);
    const adminEvents = record(adminSocket, events);

    ownerSocket.emit("workflow:join", workflowId);
    outsiderSocket.emit("workflow:join", workflowId); // must be refused
    await sleep(200);

    const res = await server.as(owner.token).patch(`/tasks/${taskId}`, { status: "done" });
    expect(res.status).toBe(200);
    await sleep(800);

    expect(ownerEvents.map(({ event }) => event)).toEqual(expect.arrayContaining(["task-updated", "activity-added"]));
    expect(adminEvents.map(({ event }) => event)).toContain("activity-added");
    expect(outsiderEvents).toHaveLength(0);
  });
});
