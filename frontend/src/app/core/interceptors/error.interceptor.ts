import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { MatSnackBar } from "@angular/material/snack-bar";
import { Observable, catchError, throwError } from "rxjs";

/** Shows a message for failed API calls. */
@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  constructor(private readonly snackBar: MatSnackBar) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(req).pipe(
      catchError((error) => {
        // 401s are handled by AuthInterceptor (refresh or sign-out). The auth forms show their errors inline;
        // only the "resend email" banner has no place for one.
        const shownInline = req.url.includes("/auth/") && !req.url.endsWith("/auth/resend-verification");
        if (error?.status !== 401 && !shownInline) {
          this.snackBar.open(error?.error?.message ?? "Request failed", "Dismiss", { duration: 3000 });
        }
        return throwError(() => error);
      })
    );
  }
}
