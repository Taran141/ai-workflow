import { HttpErrorResponse } from "@angular/common/http";
import { Component, OnInit, inject } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { AuthService } from "../../core/services/auth.service";
import { AuthStateService } from "../../core/services/auth-state.service";

@Component({
  selector: "app-verify-email",
  template: `
    <div class="auth-shell">
      <section class="surface-card auth-card auth-form-card auth-single">
        <div class="auth-brand"><span class="auth-mark" aria-hidden="true">AW</span>AI Workflow Cloud</div>
        <div class="auth-form-header">
          <div class="eyebrow">Email confirmation</div>
          <h2>{{ state === 'verified' ? 'Email confirmed' : state === 'failed' ? 'Link not valid' : 'Confirming your email...' }}</h2>
        </div>

        <div class="form-success" *ngIf="state === 'verified'">
          <mat-icon>verified</mat-icon>
          <span>Thanks! You will now receive workflow notifications by email.</span>
        </div>
        <div class="form-error" *ngIf="state === 'failed'">{{ errorMessage }}</div>

        <a [routerLink]="signedIn ? '/dashboard' : '/auth/login'" class="auth-switch" *ngIf="state !== 'pending'">
          {{ signedIn ? 'Go to the dashboard' : 'Go to sign in' }}
        </a>
      </section>
    </div>
  `
})
export class VerifyEmailComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly authState = inject(AuthStateService);
  state: "pending" | "verified" | "failed" = "pending";
  errorMessage = "";

  get signedIn() {
    return Boolean(this.authState.user);
  }

  ngOnInit() {
    const token = this.route.snapshot.queryParamMap.get("token");
    if (!token) {
      this.fail("This verification link is incomplete.");
      return;
    }
    this.authService.verifyEmail(token).subscribe({
      next: () => (this.state = "verified"),
      error: (error: HttpErrorResponse) => this.fail(error.error?.message ?? "This verification link is invalid or has expired.")
    });
  }

  private fail(message: string) {
    this.state = "failed";
    this.errorMessage = `${message.replace(/\.?$/, ".")} You can request a new link from the banner after signing in.`;
  }
}
