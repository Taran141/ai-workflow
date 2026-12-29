import { HTTP_INTERCEPTORS, HttpClient, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { MatSnackBar } from "@angular/material/snack-bar";
import { Router } from "@angular/router";
import { testUser } from "../../../testing/test-user";
import { AuthStateService } from "../services/auth-state.service";
import { AuthInterceptor } from "./auth.interceptor";

describe("AuthInterceptor", () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let authState: AuthStateService;
  let router: jasmine.SpyObj<Router>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  const unauthorized = { status: 401, statusText: "Unauthorized" };

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>("Router", ["navigateByUrl"]);
    snackBar = jasmine.createSpyObj<MatSnackBar>("MatSnackBar", ["open"]);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
        { provide: Router, useValue: router },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    authState = TestBed.inject(AuthStateService);
  });

  afterEach(() => {
    localStorage.clear();
    httpTesting.verify();
  });

  it("adds the bearer token when signed in", () => {
    authState.setSession("abc.def.ghi", testUser());
    http.get("/api/workflows").subscribe();
    const request = httpTesting.expectOne("/api/workflows");
    expect(request.request.headers.get("Authorization")).toBe("Bearer abc.def.ghi");
    request.flush({});
  });

  it("sends no Authorization header when signed out", () => {
    http.get("/api/health").subscribe();
    const request = httpTesting.expectOne("/api/health");
    expect(request.request.headers.has("Authorization")).toBeFalse();
    request.flush({});
  });

  it("refreshes an expired access token and retries the request", () => {
    authState.setSession("expired", testUser());
    let result: unknown;
    http.get("/api/workflows").subscribe((body) => (result = body));

    httpTesting.expectOne("/api/workflows").flush({ message: "Invalid token" }, unauthorized);
    const refresh = httpTesting.expectOne("/api/auth/refresh");
    expect(refresh.request.withCredentials).toBeTrue();
    refresh.flush({ token: "fresh", user: testUser() });

    const retry = httpTesting.expectOne("/api/workflows");
    expect(retry.request.headers.get("Authorization")).toBe("Bearer fresh");
    retry.flush({ items: [] });

    expect(result).toEqual({ items: [] });
    expect(authState.token).toBe("fresh");
  });

  it("uses one refresh for several requests that fail at the same time", () => {
    authState.setSession("expired", testUser());
    http.get("/api/workflows").subscribe();
    http.get("/api/notifications").subscribe();

    httpTesting.expectOne("/api/workflows").flush({}, unauthorized);
    httpTesting.expectOne("/api/notifications").flush({}, unauthorized);
    httpTesting.expectOne("/api/auth/refresh").flush({ token: "fresh", user: testUser() });

    httpTesting.expectOne("/api/workflows").flush({});
    httpTesting.expectOne("/api/notifications").flush({});
  });

  it("signs out and goes to the login page when the session cannot be refreshed", () => {
    authState.setSession("expired", testUser());
    let error: HttpErrorResponse | undefined;
    http.get("/api/workflows").subscribe({ error: (e) => (error = e) });

    httpTesting.expectOne("/api/workflows").flush({}, unauthorized);
    httpTesting.expectOne("/api/auth/refresh").flush({ message: "Session expired" }, unauthorized);

    expect(error?.status).toBe(401);
    expect(authState.token).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith("/auth/login");
    expect(snackBar.open).toHaveBeenCalled();
  });

  it("keeps the user signed in when the refresh fails for a temporary reason", () => {
    for (const temporary of [
      { status: 429, statusText: "Too Many Requests" },
      { status: 503, statusText: "Service Unavailable" }
    ]) {
      authState.setSession("expired", testUser());
      let status = 0;
      http.get("/api/workflows").subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });

      httpTesting.expectOne("/api/workflows").flush({}, unauthorized);
      httpTesting.expectOne("/api/auth/refresh").flush({}, temporary);

      expect(status).toBe(temporary.status);
      expect(authState.user).not.toBeNull();
    }
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalled();
  });

  it("does not try to refresh after a failed login", () => {
    http.post("/api/auth/login", {}).subscribe({ error: () => undefined });
    httpTesting.expectOne("/api/auth/login").flush({ message: "Invalid credentials" }, unauthorized);
    httpTesting.expectNone("/api/auth/refresh");
  });

  it("passes errors from the retried request through without signing out", () => {
    authState.setSession("expired", testUser());
    let status = 0;
    http.get("/api/workflows/1").subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });

    httpTesting.expectOne("/api/workflows/1").flush({}, unauthorized);
    httpTesting.expectOne("/api/auth/refresh").flush({ token: "fresh", user: testUser() });
    httpTesting.expectOne("/api/workflows/1").flush({ message: "Not found" }, { status: 404, statusText: "Not Found" });

    expect(status).toBe(404);
    expect(authState.token).toBe("fresh");
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
