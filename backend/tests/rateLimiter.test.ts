import { TestServer, startTestServer } from "./helpers/testServer";

describe("API rate limit", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterAll(async () => {
    await server.close();
  });

  it("counts signed-in people separately, so one cannot use up the limit of others on the same IP", async () => {
    const busy = await server.register("Busy");
    const colleague = await server.register("Colleague");

    for (let sent = 0; sent < 300; sent += 50) {
      await Promise.all(Array.from({ length: 50 }, () => server.as(busy.token).get("/notifications/unread-count")));
    }
    const blocked = await server.as(busy.token).get("/notifications/unread-count");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/too many/i);

    expect((await server.as(colleague.token).get("/notifications/unread-count")).status).toBe(200);
    // 401 (no cookie), not 429: renewing a session must still be possible from this IP.
    expect((await server.as().post("/auth/refresh")).status).toBe(401);
  });

  it("does not trust a forged token to get a separate limit", async () => {
    const forged = (userId: string) => `x.${Buffer.from(JSON.stringify({ userId })).toString("base64url")}.y`;
    const remaining = async (userId: string) =>
      Number((await server.as(forged(userId)).get("/workflows")).headers["ratelimit-remaining"]);
    const first = await remaining("a");
    expect(await remaining("b")).toBe(first - 1);
  });
});
