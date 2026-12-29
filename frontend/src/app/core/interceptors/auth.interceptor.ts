import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { MatSnackBar } from "@angular/material/snack-bar";
import { Router } from "@angular/router";
import { Observable, catchError, switchMap, throwError } from "rxjs";
import { AuthStateService } from "../services/auth-state.service";
import { SessionService } from "../services/session.service";

/** Endpoints where a 401 means "wrong credentials / invalid link", not "access token expired". */
const NO_REFRESH_ENDPOINTS = /\/auth\/(login|login-code\/verify|register|refresh|logout|forgot-password|reset-password|verify-email)$/;

/**
 * Adds the access token to API calls. When a call fails with 401 because the token expired, it refreshes the
 * token once (via the refresh cookie) and retries; if the server refuses the refresh, the session is over and
 * the user is sent to the login page.
 */
@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private readonly authState = inject(AuthStateService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const sentWithToken = Boolean(this.authState.token);
    return next.handle(this.withToken(req)).pipe(
      catchError((error: unknown) => {
        const retryable =
          sentWithToken && error instanceof HttpErrorResponse && error.status === 401 && !NO_REFRESH_ENDPOINTS.test(req.url);
        if (!retryable) {
          return throwError(() => error);
        }

        return this.session.refresh().pipe(
          // Only a refused refresh ends the session; errors from the retried request are passed through as-is.
          catchError((refreshError: unknown) => {
            if (refreshError instanceof HttpErrorResponse && ![401, 403].includes(refreshError.status)) {
              // Rate limit, restart or lost connection: the session is still valid, so a later try can work.
              this.snackBar.open(refreshError.error?.message ?? "Request failed", "Dismiss", { duration: 3000 });
              return throwError(() => refreshError);
            }
            this.expireSession();
            return throwError(() => error);
          }),
          switchMap(() => next.handle(this.withToken(req)))
        );
      })
    );
  }

  private withToken(req: HttpRequest<unknown>) {
    const token = this.authState.token;
    return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  }

  private expireSession() {
    if (!this.authState.user) {
      return;
    }
    this.authState.clearSession();
    this.router.navigateByUrl("/auth/login");
    this.snackBar.open("Your session has expired. Please sign in again.", "Dismiss", { duration: 4000 });
  }
}
