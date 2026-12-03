import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { testUser } from "../../../testing/test-user";
import { AuthStateService } from "./auth-state.service";
import { SessionService } from "./session.service";

describe("SessionService and AuthStateService", () => {
  let httpTesting: HttpTestingController;
  let session: SessionService;
  let authState: AuthStateService;

  beforeEach(() => {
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
    const restored = session.restore();
    httpTesting.expectOne("/api/auth/refresh").flush({ token: "restored", user: testUser({ name: "Back Again" }) });
    await restored;

    expect(authState.token).toBe("restored");
    expect(authState.user?.name).toBe("Back Again");
  });

  it("starts signed out, without failing, when there is no valid refresh cookie", async () => {
    const restored = session.restore();
    httpTesting.expectOne("/api/auth/refresh").flush({ message: "Not signed in" }, { status: 401, statusText: "Unauthorized" });
    await restored;

    expect(authState.token).toBeNull();
    expect(authState.user).toBeNull();
  });
});
