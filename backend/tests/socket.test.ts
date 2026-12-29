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

  it("stops live updates for someone removed from the workflow, but not for the people who stay", async () => {
    const removed = await server.register("Removed");
    const setParticipants = (participants: string[]) =>
      server.as(owner.token).patch(`/workflows/${workflowId}`, { participants });
    await setParticipants([removed.id, admin.id]);

    const removedSocket = await server.connectSocket(removed.token);
    const adminSocket = await server.connectSocket(admin.token);
    const removedEvents = record(removedSocket, ["task-comment-added"]);
    const adminEvents = record(adminSocket, ["task-comment-added"]);
    removedSocket.emit("workflow:join", workflowId);
    adminSocket.emit("workflow:join", workflowId);
    await sleep(200);

    await server.as(owner.token).post(`/tasks/${taskId}/comments`, { message: "before" });
    await sleep(200);
    expect(removedEvents).toHaveLength(1);

    expect((await setParticipants([])).status).toBe(200);
    await server.as(owner.token).post(`/tasks/${taskId}/comments`, { message: "after" });
    await sleep(300);

    expect(removedEvents).toHaveLength(1);
    // Admins may see every workflow, so taking one off the list does not cut them off.
    expect(adminEvents).toHaveLength(2);
  });

  it("tells members and viewers once when a workflow's status changes", async () => {
    const ownerSocket = await server.connectSocket(owner.token);
    const adminSocket = await server.connectSocket(admin.token);
    const outsiderSocket = await server.connectSocket(outsider.token);
    const [ownerEvents, adminEvents, outsiderEvents] = [ownerSocket, adminSocket, outsiderSocket].map((socket) =>
      record(socket, ["workflow-updated"])
    );
    ownerSocket.emit("workflow:join", workflowId);
    adminSocket.emit("workflow:join", workflowId);
    await sleep(200);

    expect((await server.as(owner.token).patch(`/workflows/${workflowId}`, { status: "draft" })).status).toBe(200);
    await sleep(500);

    const expected = [{ event: "workflow-updated", payload: { workflowId, status: "draft" } }];
    expect(ownerEvents).toEqual(expected);
    expect(adminEvents).toEqual(expected);
    expect(outsiderEvents).toHaveLength(0);
  });

  it("applies a demotion to connections that are already open", async () => {
    const demoted = await server.register("Demoted");
    await server.as(admin.token).patch(`/users/${demoted.id}/role`, { role: "admin" });
    const socket = await server.connectSocket(demoted.token);
    const events = record(socket, ["activity-added", "task-comment-added"]);

    await server.as(admin.token).patch(`/users/${demoted.id}/role`, { role: "user" });
    await sleep(200);
    // The browser app reconnects by itself (SocketService); the new connection gets the new role.
    socket.connect();
    await sleep(200);
    expect(socket.connected).toBe(true);
    socket.emit("workflow:join", workflowId);
    await sleep(200);

    await server.as(owner.token).post("/workflows", { title: "Private to the owner" });
    await server.as(owner.token).post(`/tasks/${taskId}/comments`, { message: "private" });
    await sleep(500);
    expect(events).toHaveLength(0);
  });
});
