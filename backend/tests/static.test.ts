import fs from "fs";
import os from "os";
import path from "path";
import request from "supertest";

describe("serving the built frontend (STATIC_DIR)", () => {
  it("serves app files and the app shell for browser routes, but never for API paths", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frontend-"));
    fs.writeFileSync(path.join(dir, "index.html"), "<app-root></app-root>");
    fs.writeFileSync(path.join(dir, "main.js"), "console.log('app')");
    process.env.STATIC_DIR = dir;
    // Imported after STATIC_DIR is set, because the config is read once on import.
    const { createApp } = await import("../src/app");
    const app = createApp();

    expect((await request(app).get("/main.js")).text).toContain("console.log('app')");
    const shell = await request(app).get("/");
    expect(shell.text).toContain("<app-root>");
    expect(shell.headers["content-security-policy"]).toContain("frame-src 'self' https://*.daily.co"); // video calls
    expect(shell.headers["content-security-policy"]).toContain("connect-src 'self' https://*.livekit.cloud wss://*.livekit.cloud");
    expect((await request(app).get("/workflows/123")).text).toContain("<app-root>");
    expect((await request(app).get("/api/health/live")).body).toEqual({ status: "ok" });
    expect((await request(app).get("/api/no-such-route")).text).not.toContain("<app-root>");
    expect((await request(app).get("/socket.io/")).text).not.toContain("<app-root>");
  });
});
