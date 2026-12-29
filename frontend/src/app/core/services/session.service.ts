import { HttpBackend, HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable, finalize, firstValueFrom, shareReplay, tap, timeout } from "rxjs";
import { appConfig } from "../config/app-config";
import { AuthResponse } from "../models/auth.models";
import { AuthStateService } from "./auth-state.service";

/** The first page waits for restore(), so a slow or sleeping backend must not hold it up for long. */
const RESTORE_TIMEOUT_MS = 5000;

/**
 * Exchanges the httpOnly refresh cookie for a fresh access token.
 * Uses HttpBackend directly so these calls skip the interceptors (no token header, no refresh-on-401 loop).
 */
@Injectable({ providedIn: "root" })
export class SessionService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly authState = inject(AuthStateService);
  private refreshInFlight$?: Observable<AuthResponse>;

  /** Concurrent callers (e.g. several requests failing with 401 at once) share a single refresh request. */
  refresh(): Observable<AuthResponse> {
    if (!this.refreshInFlight$) {
      this.refreshInFlight$ = this.http
        .post<AuthResponse>(`${appConfig.apiBaseUrl}/auth/refresh`, {}, { withCredentials: true })
        .pipe(
          tap((response) => this.authState.setSession(response.token, response.user)),
          finalize(() => (this.refreshInFlight$ = undefined)),
          shareReplay({ bufferSize: 1, refCount: false })
        );
    }
    return this.refreshInFlight$;
  }

  /**
   * Runs once at startup: signs the user back in if their refresh cookie is still valid. Never rejects.
   * Skipped when this browser never signed in; stops waiting after RESTORE_TIMEOUT_MS. The user then sees
   * the login page, which moves on by itself if the refresh still succeeds.
   */
  restore(): Promise<void> {
    if (!this.authState.hadSession) return Promise.resolve();
    return firstValueFrom(this.refresh().pipe(timeout(RESTORE_TIMEOUT_MS))).then(
      () => undefined,
      () => undefined
    );
  }
}
