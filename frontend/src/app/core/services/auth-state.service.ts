import { Injectable } from "@angular/core";
import { BehaviorSubject, filter, map, pairwise } from "rxjs";
import { User } from "../models/auth.models";

const LEGACY_STORAGE_KEYS = ["ai-workflow-token", "ai-workflow-user"];
// Not a secret: only says this browser had a session, so startup can skip the refresh call for everyone else.
const SIGNED_IN_HINT_KEY = "ai-workflow-signed-in";

/**
 * The signed-in user and their short-lived access token, kept in memory only so an XSS bug cannot read the
 * token from storage. After a reload the session is restored from the httpOnly refresh cookie (SessionService).
 */
@Injectable({ providedIn: "root" })
export class AuthStateService {
  private accessToken: string | null = null;
  private readonly userSubject = new BehaviorSubject<User | null>(null);
  readonly user$ = this.userSubject.asObservable();
  /** Emits whenever nobody is signed in (also right away); stores use it to drop the previous user's data. */
  readonly signedOut$ = this.user$.pipe(filter((user) => !user));
  /** Emits the new role when an admin changes it while this person is signed in. */
  readonly roleChanged$ = this.user$.pipe(
    pairwise(),
    filter(([before, now]) => !!before && before._id === now?._id && before.role !== now.role),
    map(([, now]) => now!.role)
  );

  constructor() {
    // Older versions persisted the token in localStorage; remove it.
    try {
      LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    } catch {
      // Storage can be unavailable (e.g. blocked); nothing to clean up then.
    }
  }

  get token() {
    return this.accessToken;
  }

  get user() {
    return this.userSubject.value;
  }

  /** True when this browser signed in before and has not signed out since. */
  get hadSession() {
    try {
      return localStorage.getItem(SIGNED_IN_HINT_KEY) === "1";
    } catch {
      return true; // Storage blocked: we cannot tell, so try the refresh cookie.
    }
  }

  setSession(token: string, user: User) {
    this.accessToken = token;
    this.userSubject.next(user);
    this.setHint(true);
  }

  updateUser(user: User) {
    this.userSubject.next(user);
  }

  clearSession() {
    this.accessToken = null;
    this.userSubject.next(null);
    this.setHint(false);
  }

  private setHint(signedIn: boolean) {
    try {
      if (signedIn) localStorage.setItem(SIGNED_IN_HINT_KEY, "1");
      else localStorage.removeItem(SIGNED_IN_HINT_KEY);
    } catch {
      // Storage blocked: restore() then always tries the refresh cookie.
    }
  }
}
