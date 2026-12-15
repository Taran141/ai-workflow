import { HttpErrorResponse } from "@angular/common/http";
import { Component, inject } from "@angular/core";
import { FormBuilder, Validators } from "@angular/forms";
import { finalize } from "rxjs";
import { AuthService } from "../../core/services/auth.service";

@Component({
  selector: "app-forgot-password",
  template: `
    <div class="auth-shell">
      <section class="surface-card auth-card auth-form-card auth-single">
        <div class="auth-brand"><span class="auth-mark" aria-hidden="true">AW</span>AI Workflow Cloud</div>
        <div class="auth-form-header">
          <div class="eyebrow">Account recovery</div>
          <h2>Reset your password</h2>
          <p>Enter the email you signed up with and we'll send you a link to choose a new password.</p>
        </div>

        <div class="form-success" *ngIf="sentMessage; else requestForm">
          <mat-icon>mark_email_read</mat-icon>
          <span>{{ sentMessage }}</span>
        </div>

        <ng-template #requestForm>
          <form class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
            <label class="auth-field" [class.has-error]="form.controls.email.touched && form.controls.email.invalid">
              <span class="auth-label">Email</span>
              <input class="auth-input" type="email" formControlName="email" placeholder="name@company.com" />
              <span class="auth-help auth-help-error" *ngIf="form.controls.email.touched && form.controls.email.invalid">
                Enter a valid email address.
              </span>
            </label>
            <div class="form-error" *ngIf="submitError">{{ submitError }}</div>
            <div class="auth-actions">
              <button type="submit" class="primary-action" [disabled]="isSubmitting || form.invalid">
                {{ isSubmitting ? 'Sending...' : 'Send reset link' }}
              </button>
            </div>
          </form>
        </ng-template>

        <a routerLink="/auth/login" class="auth-switch">Back to sign in</a>
      </section>
    </div>
  `
})
export class ForgotPasswordComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  isSubmitting = false;
  submitError = "";
  sentMessage = "";

  readonly form = this.fb.nonNullable.group({
    email: ["", [Validators.required, Validators.email]]
  });

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.isSubmitting = true;
    this.submitError = "";
    this.authService
      .forgotPassword(this.form.getRawValue().email)
      .pipe(finalize(() => (this.isSubmitting = false)))
      .subscribe({
        next: (response) => (this.sentMessage = response.message),
        error: (error: HttpErrorResponse) => {
          this.submitError = error.error?.message ?? "Could not send the reset link. Please try again.";
        }
      });
  }
}
