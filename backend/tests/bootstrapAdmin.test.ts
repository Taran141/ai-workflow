import { TestServer, startTestServer } from "./helpers/testServer";

describe("first account", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterAll(async () => {
    await server.close();
  });

  it("creates exactly one admin when several people sign up at the same moment", async () => {
    const users = await Promise.all(["Ann", "Ben", "Cat", "Dev", "Eve", "Fay"].map((name) => server.register(name)));
    expect(users.map(({ user }) => user.role).sort()).toEqual(["admin", "user", "user", "user", "user", "user"]);
    users.forEach(({ user }) => expect(user).not.toHaveProperty("bootstrapAdmin"));
  });
});
