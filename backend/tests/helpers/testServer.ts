import { randomUUID } from "crypto";
import http from "http";
import { AddressInfo } from "net";
import mongoose from "mongoose";
import { io as ioClient, Socket } from "socket.io-client";
import request from "supertest";
import { createApp } from "../../src/app";
import { registerEventHandlers } from "../../src/events/registerHandlers";
import { EventModel } from "../../src/models/Event";
import { createSocketServer } from "../../src/socket";

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Falsy = false | 0 | "" | null | undefined;

/** Polls until `condition` returns a truthy value (or throws after `timeoutMs`). */
export const waitFor = async <T>(condition: () => Promise<T | Falsy> | T | Falsy, timeoutMs = 5000): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await condition();
    if (result) return result as T;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await sleep(25);
  }
};

/** Connects mongoose to a fresh, uniquely named database on the shared in-memory server. */
export const connectTestDatabase = async () => {
  await mongoose.connect(process.env.MONGODB_URI!, { dbName: `test_${randomUUID().replace(/-/g, "")}` });
  await mongoose.connection.syncIndexes();
  return async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  };
};

/** Waits until every emitted domain event has been handled (events are processed asynchronously). */
export const settleEvents = async () => {
  await sleep(50);
  await waitFor(async () => (await EventModel.countDocuments({ status: "pending" })) === 0);
};

export interface TestUser {
  id: string;
  token: string;
  user: Record<string, unknown>;
}

/** Boots the real app (HTTP + Socket.IO + event handlers) on a random port with its own database. */
export const startTestServer = async () => {
  const disconnectDatabase = await connectTestDatabase();
  registerEventHandlers();
  const server = http.createServer(createApp());
  const io = createSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];

  const as = (token?: string) => {
    const withAuth = (test: request.Test) => (token ? test.set("Authorization", `Bearer ${token}`) : test);
    return {
      get: (path: string) => withAuth(request(baseUrl).get(`/api${path}`)),
      post: (path: string, body?: unknown) => withAuth(request(baseUrl).post(`/api${path}`)).send(body as object),
      patch: (path: string, body?: unknown) => withAuth(request(baseUrl).patch(`/api${path}`)).send(body as object),
      delete: (path: string) => withAuth(request(baseUrl).delete(`/api${path}`))
    };
  };

  const register = async (name: string, extra: Record<string, unknown> = {}): Promise<TestUser> => {
    const res = await as().post("/auth/register", {
      name,
      email: `${name.toLowerCase()}@example.com`,
      password: "Password123",
      phone: "+91 9876543210",
      ...extra
    });
    if (res.status !== 201) {
      throw new Error(`register ${name} failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return { id: res.body.user._id, token: res.body.token, user: res.body.user };
  };

  const connectSocket = (token: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = ioClient(baseUrl, { auth: { token }, transports: ["websocket"], reconnection: false });
      sockets.push(socket);
      socket.on("connect", () => resolve(socket));
      socket.on("connect_error", reject);
    });

  const close = async () => {
    sockets.forEach((socket) => socket.close());
    await settleEvents().catch(() => undefined);
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await disconnectDatabase();
  };

  return { baseUrl, as, register, connectSocket, close };
};

export type TestServer = Awaited<ReturnType<typeof startTestServer>>;
