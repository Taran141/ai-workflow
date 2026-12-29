import { Injectable } from "@angular/core";
import { Router } from "@angular/router";
import { finalize, tap } from "rxjs";
import { AuthResponse, User } from "../models/auth.models";
import { ApiService } from "./api.service";
import { AuthStateService } from "./auth-state.service";

interface MessageResponse {
  message: string;
}

@Injectable({ providedIn: "root" })
export class AuthService {
  constructor(
    private readonly api: ApiService,
    private readonly authState: AuthStateService,
    private readonly router: Router
  ) {}

  login(payload: { email: string; password: string }) {
    return this.api.post<AuthResponse>("/auth/login", payload).pipe(
      tap((response) => this.authState.setSession(response.token, response.user))
    );
  }

  /** Emails a 6-digit sign-in code (the server answers the same way for unknown emails). */
  requestLoginCode(email: string) {
    return this.api.post<MessageResponse>("/auth/login-code", { email });
  }

  loginWithCode(payload: { email: string; code: string }) {
    return this.api.post<AuthResponse>("/auth/login-code/verify", payload).pipe(
      tap((response) => this.authState.setSession(response.token, response.user))
    );
  }

  register(payload: { name: string; email: string; password: string; phone?: string }) {
    return this.api.post<AuthResponse>("/auth/register", payload).pipe(
      tap((response) => this.authState.setSession(response.token, response.user))
    );
  }

  /** Ends the session on the server (revokes the refresh cookie), then locally. */
  logout() {
    this.api
      .post<void>("/auth/logout", {})
      .pipe(
        finalize(() => {
          this.authState.clearSession();
          this.router.navigateByUrl("/auth/login");
        })
      )
      .subscribe({ error: () => undefined });
  }

  /** Only same-app paths are followed, so a crafted ?returnUrl= cannot send the user to another site. */
  goToReturnUrl() {
    const returnUrl: unknown = this.router.parseUrl(this.router.url).queryParams["returnUrl"];
    // Browsers treat "//host" and "/\host" as other sites.
    this.router.navigateByUrl(typeof returnUrl === "string" && /^\/(?![/\\])/.test(returnUrl) ? returnUrl : "/dashboard");
  }

  forgotPassword(email: string) {
    return this.api.post<MessageResponse>("/auth/forgot-password", { email });
  }

  resetPassword(token: string, password: string) {
    return this.api.post<MessageResponse>("/auth/reset-password", { token, password });
  }

  verifyEmail(token: string) {
    return this.api.post<User>("/auth/verify-email", { token }).pipe(
      tap((user) => {
        if (this.authState.user?._id === user._id) {
          this.authState.updateUser(user);
        }
      })
    );
  }

  resendVerification() {
    return this.api.post<MessageResponse>("/auth/resend-verification", {});
  }
}
