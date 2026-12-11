import { TestServer, startTestServer } from "./helpers/testServer";

describe("auth", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterAll(async () => {
    await server.close();
  });

  it("makes the first account the admin", async () => {
    const alice = await server.register("Alice");
    expect(alice.user.role).toBe("admin");
  });

  it("ignores a role sent in the registration body", async () => {
    const bob = await server.register("Bob", { role: "admin" });
    expect(bob.user.role).toBe("user");
  });

  it("never returns the password hash", async () => {
    const carol = await server.register("Carol");
    expect(carol.user).not.toHaveProperty("password");

    const login = await server.as().post("/auth/login", { email: "carol@example.com", password: "Password123" });
    expect(login.status).toBe(200);
    expect(login.body.user).not.toHaveProperty("password");
  });

  it("logs in regardless of email casing", async () => {
    const res = await server.as().post("/auth/login", { email: "  CAROL@Example.com ", password: "Password123" });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
  });

  it("rejects a wrong password", async () => {
    const res = await server.as().post("/auth/login", { email: "carol@example.com", password: "WrongPass123" });
    expect(res.status).toBe(401);
  });

  it("rejects a duplicate email", async () => {
    const res = await server.as().post("/auth/register", { name: "Carol Again", email: "carol@example.com", password: "Password123" });
    expect(res.status).toBe(409);
  });

  it("validates registration input", async () => {
    const res = await server.as().post("/auth/register", { name: "Weak", email: "weak@example.com", password: "password" });
    expect(res.status).toBe(400);
  });

  it("stores phone numbers in E.164 and requires a country code", async () => {
    const erin = await server.register("Erin", { phone: "+91 98765-43210" });
    const me = await server.as(erin.token).get("/auth/me");
    expect(me.body.phone).toBe("+919876543210");

    const res = await server.as().post("/auth/register", {
      name: "Frank",
      email: "frank@example.com",
      password: "Password123",
      phone: "9876543210"
    });
    expect(res.status).toBe(400);
  });

  it("rejects missing and invalid tokens", async () => {
    expect((await server.as().get("/workflows")).status).toBe(401);
    expect((await server.as("not-a-jwt").get("/workflows")).status).toBe(401);
  });

  it("applies role changes to existing tokens immediately", async () => {
    const alice = await server.as().post("/auth/login", { email: "alice@example.com", password: "Password123" });
    const dave = await server.register("Dave");
    const owner = await server.register("Owner");
    const workflow = await server.as(owner.token).post("/workflows", { title: "Owner only" });

    expect((await server.as(dave.token).get(`/workflows/${workflow.body._id}`)).status).toBe(404);
    expect((await server.as(alice.body.token).patch(`/users/${dave.id}/role`, { role: "admin" })).status).toBe(200);
    expect((await server.as(dave.token).get(`/workflows/${workflow.body._id}`)).status).toBe(200);
    expect((await server.as(alice.body.token).patch(`/users/${dave.id}/role`, { role: "user" })).status).toBe(200);
    expect((await server.as(dave.token).get(`/workflows/${workflow.body._id}`)).status).toBe(404);
  });
});
