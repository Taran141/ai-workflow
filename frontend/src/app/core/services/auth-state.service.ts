import { Injectable } from "@angular/core";
import { BehaviorSubject } from "rxjs";
import { User } from "../models/auth.models";

const LEGACY_STORAGE_KEYS = ["ai-workflow-token", "ai-workflow-user"];

/**
 * The signed-in user and their short-lived access token, kept in memory only so an XSS bug cannot read the
 * token from storage. After a reload the session is restored from the httpOnly refresh cookie (SessionService).
 */
@Injectable({ providedIn: "root" })
export class AuthStateService {
  private accessToken: string | null = null;
  private readonly userSubject = new BehaviorSubject<User | null>(null);
  readonly user$ = this.userSubject.asObservable();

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

  setSession(token: string, user: User) {
    this.accessToken = token;
    this.userSubject.next(user);
  }

  updateUser(user: User) {
    this.userSubject.next(user);
  }

  clearSession() {
    this.accessToken = null;
    this.userSubject.next(null);
  }
}
