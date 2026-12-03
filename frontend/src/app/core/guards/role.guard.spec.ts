import { TestBed } from "@angular/core/testing";
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from "@angular/router";
import { testUser } from "../../../testing/test-user";
import { AuthStateService } from "../services/auth-state.service";
import { roleGuard } from "./role.guard";

describe("roleGuard", () => {
  const runGuard = (roles?: string[]) =>
    TestBed.runInInjectionContext(() =>
      roleGuard({ data: roles ? { roles } : {} } as unknown as ActivatedRouteSnapshot, {} as RouterStateSnapshot)
    );

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it("allows routes that do not require a role", () => {
    expect(runGuard()).toBeTrue();
  });

  it("allows users whose role is listed", () => {
    TestBed.inject(AuthStateService).setSession("token", testUser({ role: "admin" }));
    expect(runGuard(["admin"])).toBeTrue();
  });

  it("sends other users to the dashboard", () => {
    TestBed.inject(AuthStateService).setSession("token", testUser({ role: "user" }));
    const result = runGuard(["admin"]);
    expect(result instanceof UrlTree).toBeTrue();
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/dashboard");
  });
});
