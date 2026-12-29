import request from "supertest";
import { RefreshTokenModel } from "../src/models/RefreshToken";
import { NotificationModel } from "../src/models/Notification";
import { UserModel } from "../src/models/User";
import { UserTokenModel } from "../src/models/UserToken";
import { EmailService } from "../src/services/email.service";
import { hashToken } from "../src/utils/secureToken";
import { TestServer, settleEvents, sleep, startTestServer } from "./helpers/testServer";

const REFRESH_COOKIE = "refresh_token";

/** Returns the raw Set-Cookie header for the refresh cookie, if the response set one. */
const refreshSetCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((cookie) => cookie.startsWith(`${REFRESH_COOKIE}=`));

const refreshCookieValue = (res: request.Response) => refreshSetCookie(res)?.split(";")[0].split("=")[1];

describe("sessions, password reset and email verification", () => {
  let server: TestServer;
  let sentEmails: Array<{ to: string; subject: string; text: string }>;

  const refreshWith = (cookie: string, origin?: string) => {
    const req = request(server.baseUrl).post("/api/auth/refresh").set("Cookie", `${REFRESH_COOKIE}=${cookie}`);
    return origin ? req.set("Origin", origin) : req;
  };
  const login = (email: string, password = "Password123") =>
    request(server.baseUrl).post("/api/auth/login").send({ email, password });
  const linkToken = (text: string) => decodeURIComponent(/token=([^\s&]+)/.exec(text)?.[1] ?? "");
  const lastEmailTo = (to: string) => [...sentEmails].reverse().find((email) => email.to === to);

  beforeAll(async () => {
    server = await startTestServer();
    await server.register("Admin");
  });

  beforeEach(() => {
    sentEmails = [];
    jest.spyOn(EmailService.prototype, "send").mockImplementation(async (payload) => {
      sentEmails.push(payload);
      return { skipped: false as const, messageId: `test-${sentEmails.length}` };
    });
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await server.close();
  });

  describe("refresh tokens", () => {
    beforeAll(async () => {
      await server.register("Sam");
    });

    it("are set as an httpOnly, SameSite=Strict cookie scoped to the auth endpoints", async () => {
      const res = await login("sam@example.com");
      expect(res.status).toBe(200);
      expect(res.body).not.toHaveProperty("refreshToken");
      const cookie = refreshSetCookie(res)!;
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/api\/auth/);
    });

    it("issue short-lived access tokens", async () => {
      const res = await login("sam@example.com");
      const claims = JSON.parse(Buffer.from(res.body.token.split(".")[1], "base64url").toString());
      expect(claims.exp - claims.iat).toBe(15 * 60);
    });

    it("can be exchanged for a new access token, rotating the cookie", async () => {
      const first = refreshCookieValue(await login("sam@example.com"))!;
      const res = await refreshWith(first);
      expect(res.status).toBe(200);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({ email: "sam@example.com" });
      expect(refreshCookieValue(res)).not.toBe(first);

      const authed = await server.as(res.body.token).get("/auth/me");
      expect(authed.status).toBe(200);
    });

    it("allow two refreshes at the same moment (e.g. two tabs)", async () => {
      const cookie = refreshCookieValue(await login("sam@example.com"))!;
      const [a, b] = await Promise.all([refreshWith(cookie), refreshWith(cookie)]);
      expect([a.status, b.status]).toEqual([200, 200]);
    });

    // Moves a token's rotation outside the concurrent-refresh grace window.
    const endGraceWindow = (cookie: string) =>
      RefreshTokenModel.updateOne({ tokenHash: hashToken(cookie) }, { revokedAt: new Date(Date.now() - 60_000) });

    it("revoke the whole session when a replaced token is used again (stolen cookie)", async () => {
      const original = refreshCookieValue(await login("sam@example.com"))!;
      const next = refreshCookieValue(await refreshWith(original))!;
      const latest = refreshCookieValue(await refreshWith(next))!;
      await endGraceWindow(original);

      expect((await refreshWith(original)).status).toBe(401);
      expect((await refreshWith(latest)).status).toBe(401);
    });

    it("keep the session when the reply to a refresh never reached the browser", async () => {
      const original = refreshCookieValue(await login("sam@example.com"))!;
      await refreshWith(original); // reply lost: the browser still holds `original`
      await endGraceWindow(original);

      const recovered = await refreshWith(original);
      expect(recovered.status).toBe(200);
      expect((await refreshWith(refreshCookieValue(recovered)!)).status).toBe(200);
    });

    it("revoke the whole session when both the replaced token and its successor turn up", async () => {
      const original = refreshCookieValue(await login("sam@example.com"))!;
      const next = refreshCookieValue(await refreshWith(original))!;
      await endGraceWindow(original);
      const recovered = refreshCookieValue(await refreshWith(original))!;

      expect((await refreshWith(next)).status).toBe(401);
      expect((await refreshWith(recovered)).status).toBe(401);
    });

    it("do not come back after logout through a replaced token", async () => {
      const original = refreshCookieValue(await login("sam@example.com"))!;
      const next = refreshCookieValue(await refreshWith(original))!;
      await endGraceWindow(original);
      await request(server.baseUrl).post("/api/auth/logout").set("Cookie", `${REFRESH_COOKIE}=${next}`);

      expect((await refreshWith(original)).status).toBe(401);
    });

    it("are rejected when missing, unknown, or sent from another site", async () => {
      expect((await request(server.baseUrl).post("/api/auth/refresh")).status).toBe(401);
      expect((await refreshWith("not-a-real-token")).status).toBe(401);

      const cookie = refreshCookieValue(await login("sam@example.com"))!;
      expect((await refreshWith(cookie, "https://evil.example")).status).toBe(403);
      expect((await refreshWith(cookie, "http://localhost:4200")).status).toBe(200);
    });

    it("stop working after logout, and logout clears the cookie", async () => {
      const cookie = refreshCookieValue(await login("sam@example.com"))!;
      const res = await request(server.baseUrl).post("/api/auth/logout").set("Cookie", `${REFRESH_COOKIE}=${cookie}`);
      expect(res.status).toBe(204);
      expect(refreshSetCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
      expect((await refreshWith(cookie)).status).toBe(401);
    });
  });

  describe("password reset", () => {
    beforeAll(async () => {
      await server.register("Riley");
    });

    it("gives the same answer for unknown emails and sends nothing", async () => {
      const res = await server.as().post("/auth/forgot-password", { email: "nobody@example.com" });
      expect(res.status).toBe(200);
      expect(sentEmails).toHaveLength(0);

      const known = await server.as().post("/auth/forgot-password", { email: "riley@example.com" });
      expect(known.body).toEqual(res.body);
      expect(lastEmailTo("riley@example.com")?.text).toContain("/auth/reset-password?token=");
    });

    it("changes the password once and signs out existing sessions", async () => {
      const before = await login("riley@example.com");
      const oldCookie = refreshCookieValue(before)!;
      await server.as().post("/auth/forgot-password", { email: "riley@example.com" });
      const token = linkToken(lastEmailTo("riley@example.com")!.text);
      await sleep(1100); // access tokens record issue time in whole seconds

      expect((await server.as().post("/auth/reset-password", { token, password: "weak" })).status).toBe(400);
      const reset = await server.as().post("/auth/reset-password", { token, password: "NewPassword456" });
      expect(reset.status).toBe(200);

      expect((await login("riley@example.com")).status).toBe(401);
      expect((await login("riley@example.com", "NewPassword456")).status).toBe(200);
      expect((await server.as().post("/auth/reset-password", { token, password: "Another789Pass" })).status).toBe(400);
      expect((await refreshWith(oldCookie)).status).toBe(401);
      expect((await server.as(before.body.token).get("/auth/me")).status).toBe(401);
    });

    it("only honours the newest link, and only before it expires", async () => {
      await server.as().post("/auth/forgot-password", { email: "riley@example.com" });
      const older = linkToken(lastEmailTo("riley@example.com")!.text);
      await server.as().post("/auth/forgot-password", { email: "riley@example.com" });
      const newer = linkToken(lastEmailTo("riley@example.com")!.text);

      expect((await server.as().post("/auth/reset-password", { token: older, password: "Password999X" })).status).toBe(400);

      await UserTokenModel.updateOne({ tokenHash: hashToken(newer) }, { expiresAt: new Date(Date.now() - 1000) });
      expect((await server.as().post("/auth/reset-password", { token: newer, password: "Password999X" })).status).toBe(400);
    });
  });

  describe("email verification", () => {
    it("marks new accounts unverified and verifies them with the emailed link", async () => {
      const casey = await server.register("Casey");
      expect(casey.user.emailVerified).toBe(false);
      const token = linkToken(lastEmailTo("casey@example.com")!.text);

      const verified = await server.as().post("/auth/verify-email", { token });
      expect(verified.status).toBe(200);
      expect(verified.body.emailVerified).toBe(true);
      expect((await server.as(casey.token).get("/auth/me")).body.emailVerified).toBe(true);
      expect((await server.as().post("/auth/verify-email", { token })).status).toBe(400);
    });

    it("can resend the link until the address is verified", async () => {
      const drew = await server.register("Drew");
      const resend = await server.as(drew.token).post("/auth/resend-verification");
      expect(resend.status).toBe(200);
      const token = linkToken(lastEmailTo("drew@example.com")!.text);
      await server.as().post("/auth/verify-email", { token });

      expect((await server.as(drew.token).post("/auth/resend-verification")).status).toBe(400);
    });

    it("treats accounts created before verification existed as verified", async () => {
      const { insertedId } = await UserModel.collection.insertOne({
        name: "Legacy",
        email: "legacy@example.com",
        password: "not-used",
        role: "user"
      });
      expect((await UserModel.findById(insertedId))?.emailVerified).toBe(true);
    });

    it("only emails notifications to verified addresses", async () => {
      const owner = await server.register("Owner");
      const unverified = await server.register("Unverified");
      const workflow = await server.as(owner.token).post("/workflows", { title: "Email policy" });
      const assign = () =>
        server.as(owner.token).post("/tasks", { title: "Assigned", workflowId: workflow.body._id, stageName: "Backlog", assignedTo: unverified.id });
      const emailNotifications = () => NotificationModel.countDocuments({ userId: unverified.id, channel: "EMAIL" });

      await assign();
      await settleEvents();
      expect(await emailNotifications()).toBe(0);
      expect(await NotificationModel.countDocuments({ userId: unverified.id, channel: "IN_APP" })).toBe(1);

      await server.as().post("/auth/verify-email", { token: linkToken(lastEmailTo("unverified@example.com")!.text) });
      await assign();
      await settleEvents();
      expect(await emailNotifications()).toBe(1);
    });
  });

  describe("sign-in codes", () => {
    const codeFrom = (to: string) => /Your code: (\d{6})/.exec(lastEmailTo(to)?.text ?? "")?.[1];
    const verify = (email: string, code: string) => server.as().post("/auth/login-code/verify", { email, code });

    beforeAll(async () => {
      await server.register("Otto");
    });

    it("gives the same answer for unknown emails and sends nothing", async () => {
      const unknown = await server.as().post("/auth/login-code", { email: "nobody@example.com" });
      expect(unknown.status).toBe(200);
      expect(sentEmails).toHaveLength(0);

      const known = await server.as().post("/auth/login-code", { email: "otto@example.com" });
      expect(known.body).toEqual(unknown.body);
      expect(codeFrom("otto@example.com")).toMatch(/^\d{6}$/);
    });

    it("signs in with the code, once", async () => {
      await server.as().post("/auth/login-code", { email: "otto@example.com" });
      const code = codeFrom("otto@example.com")!;

      const res = await verify("OTTO@example.com", code);
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ email: "otto@example.com" });
      expect(refreshCookieValue(res)).toBeTruthy();

      expect((await verify("otto@example.com", code)).status).toBe(401);
    });

    it("only accepts the most recent code", async () => {
      await server.as().post("/auth/login-code", { email: "otto@example.com" });
      const first = codeFrom("otto@example.com")!;
      await server.as().post("/auth/login-code", { email: "otto@example.com" });
      const second = codeFrom("otto@example.com")!;
      if (first !== second) {
        expect((await verify("otto@example.com", first)).status).toBe(401);
      }
      expect((await verify("otto@example.com", second)).status).toBe(200);
    });

    it("stops working after 5 wrong guesses", async () => {
      await server.as().post("/auth/login-code", { email: "otto@example.com" });
      const code = codeFrom("otto@example.com")!;
      const wrong = code === "000000" ? "111111" : "000000";
      for (let i = 0; i < 5; i += 1) {
        expect((await verify("otto@example.com", wrong)).status).toBe(401);
      }
      expect((await verify("otto@example.com", code)).status).toBe(401);
    });

    it("rejects codes for unknown accounts and malformed codes", async () => {
      expect((await verify("nobody@example.com", "123456")).status).toBe(401);
      expect((await verify("otto@example.com", "12ab")).status).toBe(400);
    });
  });
});
