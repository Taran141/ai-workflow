import { MongoMemoryServer } from "mongodb-memory-server-core";

export default async function globalSetup() {
  // A generous timeout: the first start (binary download, antivirus scan) can be slow on dev machines and CI.
  const mongo = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  (globalThis as { __MONGO_SERVER__?: MongoMemoryServer }).__MONGO_SERVER__ = mongo;
  // Read by tests/setup/env.ts in each test file (tests run in band, in this process).
  process.env.TEST_MONGO_URI = mongo.getUri();
}
