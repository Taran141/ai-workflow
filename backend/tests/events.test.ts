import { Types } from "mongoose";
import { EventModel } from "../src/models/Event";
import { NotificationModel } from "../src/models/Notification";
import { EventBusService } from "../src/services/eventBus.service";
import { NotificationService } from "../src/services/notification.service";
import { connectTestDatabase, waitFor } from "./helpers/testServer";

describe("event bus", () => {
  let disconnect: () => Promise<void>;
  const notifications = new NotificationService();

  beforeAll(async () => {
    disconnect = await connectTestDatabase();
  });

  afterAll(async () => {
    await disconnect();
  });

  it("retries a failed handler on the same event record without duplicating side effects", async () => {
    const bus = new EventBusService();
    const userId = new Types.ObjectId().toString();
    let calls = 0;
    bus.on("TEST_RETRY", async (_payload, { eventId }) => {
      calls += 1;
      await notifications.create({
        userId,
        title: "dedupe-test",
        message: "m",
        type: "SYSTEM",
        channel: "IN_APP",
        dedupeKey: `${eventId}:notification`
      });
      if (calls === 1) throw new Error("boom");
    });

    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    bus.emit("TEST_RETRY", { hello: "world" });
    const [event] = await waitFor(async () => {
      const events = await EventModel.find({ type: "TEST_RETRY", status: "processed" });
      return events.length ? events : undefined;
    });
    consoleError.mockRestore();

    expect(calls).toBe(2);
    expect(event.retries).toBe(1);
    expect(await EventModel.countDocuments({ type: "TEST_RETRY" })).toBe(1);
    expect(await NotificationModel.countDocuments({ title: "dedupe-test" })).toBe(1);
  });

  it("replays events left pending by a crash", async () => {
    const bus = new EventBusService();
    let handled = 0;
    bus.on("TEST_RECOVER", async () => {
      handled += 1;
    });
    const stale = await EventModel.create({ type: "TEST_RECOVER", payload: {}, status: "pending", retries: 0 });

    await bus.recoverPending(new Date(Date.now() + 1000));

    expect(handled).toBe(1);
    expect((await EventModel.findById(stale._id))?.status).toBe("processed");
  });

  it("waits for running handlers when draining (used during shutdown)", async () => {
    const bus = new EventBusService();
    let finished = false;
    bus.on("TEST_DRAIN", async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      finished = true;
    });

    bus.emit("TEST_DRAIN", {});
    await bus.drain(5_000);

    expect(finished).toBe(true);
    expect((await EventModel.findOne({ type: "TEST_DRAIN" }))?.status).toBe("processed");
  });

  it("refuses a second handler for the same event", () => {
    const bus = new EventBusService();
    bus.on("TEST_SINGLE", async () => undefined);
    expect(() => bus.on("TEST_SINGLE", async () => undefined)).toThrow();
  });
});
