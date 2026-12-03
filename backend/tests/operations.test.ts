import { Request, Response } from "express";
import { errorHandler } from "../src/middleware/error.middleware";
import { lifecycle } from "../src/utils/lifecycle";
import { TestServer, startTestServer } from "./helpers/testServer";

describe("operations", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterAll(async () => {
    await server.close();
  });

  describe("health checks", () => {
    it("reports liveness", async () => {
      const res = await server.as().get("/health/live");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: "ok" });
    });

    it("reports readiness when the database is connected", async () => {
      const res = await server.as().get("/health/ready");
      expect(res.status).toBe(200);
      expect(res.body.checks).toEqual({ database: "up", redis: "unused", shuttingDown: false });
    });

    it("reports not-ready while shutting down", async () => {
      lifecycle.shuttingDown = true;
      try {
        const res = await server.as().get("/health/ready");
        expect(res.status).toBe(503);
      } finally {
        lifecycle.shuttingDown = false;
      }
    });
  });

  describe("request ids", () => {
    it("adds a request id to every response", async () => {
      const res = await server.as().get("/health/live");
      expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("reuses a valid incoming request id and replaces an invalid one", async () => {
      const reused = await server.as().get("/health/live").set("X-Request-Id", "lb-trace-123");
      expect(reused.headers["x-request-id"]).toBe("lb-trace-123");

      const replaced = await server.as().get("/health/live").set("X-Request-Id", "bad id with spaces <script>");
      expect(replaced.headers["x-request-id"]).not.toContain("script");
    });

    it("includes the request id in 500 responses so users can report it", () => {
      const json = jest.fn();
      const res = { status: jest.fn(() => ({ json })) } as unknown as Response;
      const req = { id: "req-42", log: { error: jest.fn() } } as unknown as Request;

      errorHandler(new Error("database exploded"), req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
      expect(json).toHaveBeenCalledWith({ message: "Internal server error", requestId: "req-42" });
      expect(req.log.error).toHaveBeenCalled();
    });
  });

  describe("login rate limiting", () => {
    it("locks an account after 10 failed attempts from the same IP, without affecting other accounts", async () => {
      await server.register("Target");
      await server.register("Bystander");

      for (let attempt = 0; attempt < 10; attempt += 1) {
        const res = await server.as().post("/auth/login", { email: "target@example.com", password: "WrongPass123" });
        expect(res.status).toBe(401);
      }

      const locked = await server.as().post("/auth/login", { email: "target@example.com", password: "Password123" });
      expect(locked.status).toBe(429);

      const other = await server.as().post("/auth/login", { email: "bystander@example.com", password: "Password123" });
      expect(other.status).toBe(200);
    });
  });

  describe("API docs", () => {
    it("serves an OpenAPI document covering the API", async () => {
      const res = await server.as().get("/docs/openapi.json");
      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe("3.0.3");
      expect(Object.keys(res.body.paths)).toEqual(
        expect.arrayContaining(["/auth/login", "/workflows", "/workflows/{id}", "/tasks/{id}/comments", "/users/{id}/role"])
      );
      expect(res.body.components.securitySchemes.bearerAuth).toMatchObject({ type: "http", scheme: "bearer" });
    });

    it("serves Swagger UI", async () => {
      const res = await server.as().get("/docs/").redirects(1);
      expect(res.status).toBe(200);
      expect(res.text).toContain("swagger-ui");
    });
  });
});
