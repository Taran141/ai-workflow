import { provideHttpClient } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { AuthService } from "./auth.service";

describe("AuthService", () => {
  const destinationFor = (returnUrl?: string) => {
    const query = returnUrl === undefined ? "" : `?returnUrl=${encodeURIComponent(returnUrl)}`;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    const router = TestBed.inject(Router);
    spyOnProperty(router, "url").and.returnValue(`/auth/register${query}`);
    const navigate = spyOn(router, "navigateByUrl").and.resolveTo(true);
    TestBed.inject(AuthService).goToReturnUrl();
    return navigate.calls.mostRecent().args[0] as string;
  };

  it("returns to the page the person came for, but never to another site", () => {
    expect(destinationFor("/workflows/42")).toBe("/workflows/42");
    for (const elsewhere of [undefined, "https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"]) {
      expect(destinationFor(elsewhere)).toBe("/dashboard");
    }
  });
});
