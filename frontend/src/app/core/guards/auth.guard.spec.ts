import { TestBed } from "@angular/core/testing";
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from "@angular/router";
import { testUser } from "../../../testing/test-user";
import { AuthStateService } from "../services/auth-state.service";
import { authGuard } from "./auth.guard";

describe("authGuard", () => {
  const runGuard = (url?: string) =>
    TestBed.runInInjectionContext(() => authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it("redirects to the login page when there is no session", () => {
    const result = runGuard();
    expect(result instanceof UrlTree).toBeTrue();
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/auth/login");
  });

  it("passes the requested page to the login page", () => {
    const result = runGuard("/workflows/42");
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/auth/login?returnUrl=%2Fworkflows%2F42");
  });

  it("allows navigation when a session exists", () => {
    TestBed.inject(AuthStateService).setSession("token", testUser());
    expect(runGuard()).toBeTrue();
  });
});
