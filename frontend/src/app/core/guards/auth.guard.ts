import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { AuthStateService } from "../services/auth-state.service";

export const authGuard: CanActivateFn = (_route, state) => {
  const authState = inject(AuthStateService);
  const router = inject(Router);
  if (!authState.token) {
    // Remember where the user was going so the login page can send them back there.
    const returnUrl = state?.url && state.url !== "/" ? state.url : undefined;
    return router.createUrlTree(["/auth/login"], returnUrl ? { queryParams: { returnUrl } } : {});
  }
  return true;
};
