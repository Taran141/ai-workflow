import { env } from "../src/config/env";
import { MeetingModel } from "../src/models/Meeting";
import { UserModel } from "../src/models/User";
import { EmailService } from "../src/services/email.service";
import { TestServer, TestUser, settleEvents, startTestServer } from "./helpers/testServer";

describe("meetings", () => {
  let server: TestServer;
  let alice: TestUser; // admin (first account)
  let bob: TestUser; // organizer
  let carol: TestUser; // invited
  let dave: TestUser; // outsider

  const inAnHour = () => new Date(Date.now() + 60 * 60_000).toISOString();

  beforeAll(async () => {
    server = await startTestServer();
    alice = await server.register("Alice");
    bob = await server.register("Bob");
    carol = await server.register("Carol");
    dave = await server.register("Dave");
  });

  afterAll(async () => {
    await server.close();
  });

  it("schedules a meeting with a private video room and notifies attendees", async () => {
    const res = await server.as(bob.token).post("/meetings", { title: "Kickoff", startsAt: inAnHour(), attendees: [carol.id, bob.id] });
    expect(res.status).toBe(201);
    expect(res.body.joinUrl).toMatch(/^https:\/\/meet\.jit\.si\/WorkflowMeeting-[0-9a-f]{24}$/);
    expect(res.body.durationMinutes).toBe(30);
    expect(res.body.attendees).toEqual([carol.id]); // the organizer is not their own attendee

    await settleEvents();
    const inbox = await server.as(carol.token).get("/notifications");
    expect(inbox.body.items.map((item: { title: string }) => item.title)).toContain("Meeting scheduled: Kickoff");
  });

  it("creates a Daily room that expires after the meeting, and saves nothing when Daily fails", async () => {
    env.DAILY_API_KEY = "test-key";
    const url = "https://team.daily.co/room";
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ url })));

    try {
      const startsAt = inAnHour();
      const res = await server.as(bob.token).post("/meetings", { title: "On Daily", startsAt, durationMinutes: 45 });
      expect(res.status).toBe(201);
      expect(res.body.joinUrl).toBe(url);
      const [endpoint, init] = fetchMock.mock.calls[0];
      expect(endpoint).toBe("https://api.daily.co/v1/rooms");
      expect(init?.headers).toMatchObject({ authorization: "Bearer test-key" });
      const room = JSON.parse(String(init?.body));
      expect(room.name).toMatch(/^WorkflowMeeting-[0-9a-f]{24}$/);
      expect(room.properties.exp).toBe(Math.floor(Date.parse(startsAt) / 1000) + (45 + 60) * 60);

      fetchMock.mockResolvedValueOnce(new Response('{"error":"authentication-error"}', { status: 401 }));
      const failed = await server.as(bob.token).post("/meetings", { title: "Daily down", startsAt });
      expect(failed.status).toBe(502);
      expect(failed.body.message).toBe("Could not create the video room. Please try again.");
      expect(await MeetingModel.countDocuments({ title: "Daily down" })).toBe(0);
    } finally {
      fetchMock.mockRestore();
      env.DAILY_API_KEY = undefined;
    }
  });

  it("shows a meeting only to its organizer, attendees and admins", async () => {
    const created = await server.as(bob.token).post("/meetings", { title: "Private sync", startsAt: inAnHour(), attendees: [carol.id] });
    const titles = async (user: TestUser) =>
      (await server.as(user.token).get("/meetings")).body.items.map((item: { title: string }) => item.title);

    expect(await titles(bob)).toContain("Private sync");
    expect(await titles(carol)).toContain("Private sync");
    expect(await titles(alice)).toContain("Private sync");
    expect(await titles(dave)).not.toContain("Private sync");

    expect((await server.as(dave.token).delete(`/meetings/${created.body._id}`)).status).toBe(404);
    expect((await server.as(carol.token).delete(`/meetings/${created.body._id}`)).status).toBe(403);
    expect((await server.as(bob.token).delete(`/meetings/${created.body._id}`)).status).toBe(204);
    expect(await titles(bob)).not.toContain("Private sync");

    await settleEvents();
    const inbox = await server.as(carol.token).get("/notifications");
    expect(inbox.body.items.map((item: { title: string }) => item.title)).toContain("Meeting cancelled: Private sync");
  });

  it("emails the invite and the cancellation, only to confirmed addresses that want them", async () => {
    const erin = await server.register("Erin");
    await UserModel.updateOne({ _id: carol.id }, { emailVerified: true });
    await UserModel.updateOne({ _id: erin.id }, { emailVerified: true, "notificationPreferences.email.meetings": false });
    const send = jest.spyOn(EmailService.prototype, "send").mockResolvedValue({ skipped: false, messageId: "m1" });

    try {
      // Dave never confirmed his address and Erin opted out, so only Carol gets email.
      const created = await server.as(bob.token).post("/meetings", {
        title: "Plan <b>Q1</b>",
        startsAt: "2099-01-05T15:30:00Z",
        attendees: [carol.id, dave.id, erin.id]
      });
      await settleEvents();
      expect(send).toHaveBeenCalledTimes(1);
      const invite = send.mock.calls[0][0];
      expect(invite).toMatchObject({ to: "carol@example.com", subject: "Meeting invitation: Plan <b>Q1</b>" });
      expect(invite.text).toMatch(/Bob invited you to .* January 5, 2099 at 3:30\sPM UTC \(30 minutes\)/);
      expect(invite.text).toContain(created.body.joinUrl);
      expect(invite.html).toContain(`href="${created.body.joinUrl}"`);
      expect(invite.html).not.toContain("<b>Q1");

      await server.as(bob.token).delete(`/meetings/${created.body._id}`);
      await settleEvents();
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][0]).toMatchObject({ to: "carol@example.com", subject: "Meeting cancelled: Plan <b>Q1</b>" });
    } finally {
      send.mockRestore();
    }
  });

  it("rejects past start times and unknown attendees", async () => {
    const past = await server.as(bob.token).post("/meetings", { title: "Too late", startsAt: "2020-01-01T10:00:00Z" });
    expect(past.status).toBe(400);
    const ghost = await server.as(bob.token).post("/meetings", { title: "Ghost", startsAt: inAnHour(), attendees: ["6650f1c2a1b2c3d4e5f60718"] });
    expect(ghost.status).toBe(400);
  });
});
