import { provideHttpClient } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { ReactiveFormsModule } from "@angular/forms";
import { testUser } from "../../../testing/test-user";
import { AuthStateService } from "../../core/services/auth-state.service";
import { AuthService } from "../../core/services/auth.service";
import { LoginComponent } from "./login.component";

describe("LoginComponent", () => {
  it("leaves the login page when a slow session restore succeeds after it is shown", () => {
    TestBed.configureTestingModule({ imports: [ReactiveFormsModule], providers: [provideHttpClient()] });
    const goToReturnUrl = spyOn(TestBed.inject(AuthService), "goToReturnUrl");
    TestBed.runInInjectionContext(() => new LoginComponent());
    expect(goToReturnUrl).not.toHaveBeenCalled();

    TestBed.inject(AuthStateService).setSession("restored", testUser());
    expect(goToReturnUrl).toHaveBeenCalledTimes(1);
  });
});
