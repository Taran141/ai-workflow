import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { AuthStateService } from "../services/auth-state.service";

/** Keeps signed-in users off the sign-in and sign-up pages. */
export const guestGuard: CanActivateFn = () =>
  inject(AuthStateService).token ? inject(Router).createUrlTree(["/dashboard"]) : true;
