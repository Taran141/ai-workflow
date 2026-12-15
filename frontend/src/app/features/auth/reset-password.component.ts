import { HttpErrorResponse } from "@angular/common/http";
import { Component, inject } from "@angular/core";
import { AbstractControl, FormBuilder, ValidationErrors, Validators } from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { finalize } from "rxjs";
import { AuthService } from "../../core/services/auth.service";

const passwordPattern = /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9]).+$/;

const passwordsMatch = (group: AbstractControl): ValidationErrors | null =>
  group.get("password")?.value === group.get("confirmPassword")?.value ? null : { mismatch: true };

@Component({
  selector: "app-reset-password",
  template: `
    <div class="auth-shell">
      <section class="surface-card auth-card auth-form-card auth-single">
        <div class="auth-brand"><span class="auth-mark" aria-hidden="true">AW</span>AI Workflow Cloud</div>
        <div class="auth-form-header">
          <div class="eyebrow">Account recovery</div>
          <h2>Choose a new password</h2>
          <p>After the change you will be signed out everywhere and can sign in with the new password.</p>
        </div>

        <div class="form-error" *ngIf="!token">This reset link is incomplete. Request a new one below.</div>

        <div class="form-success" *ngIf="done; else resetForm">
          <mat-icon>check_circle</mat-icon>
          <span>{{ done }}</span>
        </div>

        <ng-template #resetForm>
          <form class="form-grid" [formGroup]="form" (ngSubmit)="submit()" *ngIf="token">
            <label class="auth-field" [class.has-error]="form.controls.password.touched && form.controls.password.invalid">
              <span class="auth-label">New password</span>
              <input class="auth-input" type="password" formControlName="password" autocomplete="new-password" />
              <span class="auth-help">Use 8+ characters with uppercase, lowercase, and a number.</span>
            </label>
            <label class="auth-field" [class.has-error]="form.controls.confirmPassword.touched && form.hasError('mismatch')">
              <span class="auth-label">Confirm new password</span>
              <input class="auth-input" type="password" formControlName="confirmPassword" autocomplete="new-password" />
              <span class="auth-help auth-help-error" *ngIf="form.controls.confirmPassword.touched && form.hasError('mismatch')">
                The passwords do not match.
              </span>
            </label>
            <div class="form-error" *ngIf="submitError">{{ submitError }}</div>
            <div class="auth-actions">
              <button type="submit" class="primary-action" [disabled]="isSubmitting || form.invalid">
                {{ isSubmitting ? 'Saving...' : 'Change password' }}
              </button>
            </div>
          </form>
        </ng-template>

        <a [routerLink]="done ? '/auth/login' : '/auth/forgot-password'" class="auth-switch">
          {{ done ? 'Go to sign in' : 'Request a new link' }}
        </a>
      </section>
    </div>
  `
})
export class ResetPasswordComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get("token") ?? "";
  isSubmitting = false;
  submitError = "";
  done = "";

  readonly form = this.fb.nonNullable.group(
    {
      password: ["", [Validators.required, Validators.minLength(8), Validators.pattern(passwordPattern)]],
      confirmPassword: ["", [Validators.required]]
    },
    { validators: passwordsMatch }
  );

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.isSubmitting = true;
    this.submitError = "";
    this.authService
      .resetPassword(this.token, this.form.getRawValue().password)
      .pipe(finalize(() => (this.isSubmitting = false)))
      .subscribe({
        next: (response) => (this.done = response.message),
        error: (error: HttpErrorResponse) => {
          this.submitError = error.error?.message ?? "Could not change the password. Please request a new link.";
        }
      });
  }
}
