import { MongoMemoryServer } from "mongodb-memory-server-core";

export default async function globalTeardown() {
  await (globalThis as { __MONGO_SERVER__?: MongoMemoryServer }).__MONGO_SERVER__?.stop();
}
