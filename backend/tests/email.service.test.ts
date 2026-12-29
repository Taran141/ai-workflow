import { env } from "../src/config/env";
import { EmailService } from "../src/services/email.service";

const email = { to: "sam@example.com", subject: "Hello", text: "Hi Sam", html: "<p>Hi Sam</p>" };

describe("EmailService", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    Object.assign(env, { EMAIL_USER: undefined, BREVO_API_KEY: undefined });
  });

  it("skips sending when nothing is configured", async () => {
    const fetchMock = jest.spyOn(global, "fetch");
    expect(await new EmailService().send(email)).toEqual({ skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends over HTTPS when a Brevo key is set", async () => {
    Object.assign(env, { EMAIL_USER: "app@example.com", BREVO_API_KEY: "test-key" });
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ messageId: "m1" }), { status: 201 }));

    expect(await new EmailService().send(email)).toEqual({ skipped: false, messageId: "m1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init?.headers).toMatchObject({ "api-key": "test-key" });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      sender: { email: "app@example.com" },
      to: [{ email: "sam@example.com" }],
      subject: "Hello",
      textContent: "Hi Sam",
      htmlContent: "<p>Hi Sam</p>"
    });
  });

  it("throws Brevo's reason when the email is rejected", async () => {
    Object.assign(env, { EMAIL_USER: "app@example.com", BREVO_API_KEY: "bad-key" });
    jest.spyOn(global, "fetch").mockResolvedValue(new Response('{"message":"Key not found"}', { status: 401 }));
    await expect(new EmailService().send(email)).rejects.toThrow(/401.*Key not found/);
  });
});
