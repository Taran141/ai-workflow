import http from "http";
import { AddressInfo } from "net";
import { io as ioClient, Socket } from "socket.io-client";
import request from "supertest";
import { createApp } from "../src/app";
import { createRedisClient } from "../src/config/redis";
import { socketGateway } from "../src/services/socketGateway.service";
import { createSocketServer } from "../src/socket";
import { connectTestDatabase, sleep, waitFor } from "./helpers/testServer";

// Needs a real Redis (CI starts one). Run locally with e.g. TEST_REDIS_URL=redis://127.0.0.1:6379 npm test
const redisUrl = process.env.TEST_REDIS_URL;
const describeWithRedis = redisUrl ? describe : describe.skip;

describeWithRedis("two server instances sharing Redis", () => {
  const startInstance = async () => {
    const server = http.createServer(createApp());
    const redis = createRedisClient(redisUrl!);
    const io = createSocketServer(server, redis);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const close = async () => {
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await redis.quit();
    };
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close };
  };

  it("delivers a broadcast from server B to a browser connected to server A", async () => {
    const disconnectDatabase = await connectTestDatabase();
    const serverA = await startInstance();
    const serverB = await startInstance(); // the gateway now broadcasts through server B
    let socket: Socket | undefined;

    try {
      const registered = await request(serverA.url)
        .post("/api/auth/register")
        .send({ name: "Redis User", email: "redis-user@example.com", password: "Password123" });
      expect(registered.status).toBe(201);

      socket = ioClient(serverA.url, { auth: { token: registered.body.token }, transports: ["websocket"], reconnection: false });
      await new Promise<void>((resolve, reject) => socket!.once("connect", () => resolve()).once("connect_error", reject));
      const received = new Promise((resolve) => socket!.once("cross-server-test", resolve));

      // The adapter subscribes asynchronously, so repeat the broadcast until it gets through.
      await waitFor(async () => {
        socketGateway.emitToUser(registered.body.user._id, "cross-server-test", { from: "B" });
        return Promise.race([received.then(() => true), sleep(100).then(() => false)]);
      });
      await expect(received).resolves.toEqual({ from: "B" });
    } finally {
      socket?.close();
      await serverA.close();
      await serverB.close();
      await disconnectDatabase();
    }
  });
});
