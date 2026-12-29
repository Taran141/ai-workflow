import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, fakeAsync, tick } from "@angular/core/testing";
import { testUser } from "../../../testing/test-user";
import { AuthStateService } from "./auth-state.service";
import { SessionService } from "./session.service";

describe("SessionService and AuthStateService", () => {
  let httpTesting: HttpTestingController;
  let session: SessionService;
  let authState: AuthStateService;

  beforeEach(() => {
    localStorage.clear(); // Other specs may leave the signed-in hint behind.
    localStorage.setItem("ai-workflow-token", "old-persisted-token");
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    httpTesting = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    authState = TestBed.inject(AuthStateService);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it("keeps the access token in memory only and removes tokens stored by older versions", () => {
    authState.setSession("in-memory", testUser());
    expect(authState.token).toBe("in-memory");
    expect(localStorage.getItem("ai-workflow-token")).toBeNull();
    expect(JSON.stringify(localStorage)).not.toContain("in-memory");
  });

  it("restores the session from the refresh cookie at startup", async () => {
    localStorage.setItem("ai-workflow-signed-in", "1");
    const restored = session.restore();
    httpTesting.expectOne("/api/auth/refresh").flush({ token: "restored", user: testUser({ name: "Back Again" }) });
    await restored;

    expect(authState.token).toBe("restored");
    expect(authState.user?.name).toBe("Back Again");
  });

  it("starts signed out, without failing, when there is no valid refresh cookie", async () => {
    localStorage.setItem("ai-workflow-signed-in", "1");
    const restored = session.restore();
    httpTesting.expectOne("/api/auth/refresh").flush({ message: "Not signed in" }, { status: 401, statusText: "Unauthorized" });
    await restored;

    expect(authState.token).toBeNull();
    expect(authState.user).toBeNull();
  });

  it("skips the refresh call when this browser never signed in", async () => {
    await session.restore();
    httpTesting.expectNone("/api/auth/refresh");
  });

  it("remembers sign-in and sign-out for the next startup", () => {
    authState.setSession("t", testUser());
    expect(authState.hadSession).toBeTrue();
    authState.clearSession();
    expect(authState.hadSession).toBeFalse();
  });

  it("stops waiting for a slow backend after 5 seconds", fakeAsync(() => {
    localStorage.setItem("ai-workflow-signed-in", "1");
    let finished = false;
    session.restore().then(() => (finished = true));
    httpTesting.expectOne("/api/auth/refresh");
    tick(4999);
    expect(finished).toBeFalse();
    tick(1);
    expect(finished).toBeTrue();
  }));
});
