import { Component, inject } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { FormBuilder, Validators } from "@angular/forms";
import { ActivatedRoute, Router } from "@angular/router";
import { finalize } from "rxjs";
import { AuthService } from "../../core/services/auth.service";

@Component({
  selector: "app-login",
  template: `
    <div class="auth-shell">
      <div class="auth-layout">
        <section class="hero-banner surface-card auth-story">
          <div class="auth-story-glow" aria-hidden="true"></div>
          <div class="auth-story-brand"><span class="auth-mark" aria-hidden="true">AW</span><div class="eyebrow">AI Workflow Cloud</div></div>
          <h1>Run complex work without making people fight the software.</h1>
          <p>
            Create workflows in plain language, track tasks in real time, and keep every handoff visible for your
            team.
          </p>
          <div class="auth-highlights">
            <div class="auth-highlight">
              <mat-icon>bolt</mat-icon>
              <span>Generate workflows from a prompt</span>
            </div>
            <div class="auth-highlight">
              <mat-icon>groups</mat-icon>
              <span>Coordinate owners, stages, and deadlines</span>
            </div>
            <div class="auth-highlight">
              <mat-icon>shield</mat-icon>
              <span>Keep an audit trail of key activity</span>
            </div>
          </div>
        </section>

        <section class="surface-card auth-card auth-form-card">
          <div class="auth-form-header">
            <div class="eyebrow">Welcome back</div>
            <h2>Sign in to your workspace</h2>
            <p>
              {{ mode === 'password' ? 'Use the email and password you registered with to continue.' : 'We will email you a one-time code. No password needed.' }}
            </p>
          </div>

          <form *ngIf="mode === 'password'" class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
            <label class="auth-field" [class.has-error]="showError('email', 'required') || showError('email', 'email')">
              <span class="auth-label">Email</span>
              <input class="auth-input" type="email" formControlName="email" placeholder="name@company.com" autocomplete="email" />
              <span class="auth-help auth-help-error" *ngIf="showError('email', 'required')">Email is required.</span>
              <span class="auth-help auth-help-error" *ngIf="showError('email', 'email')">Enter a valid email address.</span>
            </label>
            <label class="auth-field" [class.has-error]="showError('password', 'required')">
              <span class="auth-label">Password</span>
              <input class="auth-input" type="password" formControlName="password" placeholder="Enter your password" autocomplete="current-password" />
              <span class="auth-help auth-help-error" *ngIf="showError('password', 'required')">Password is required.</span>
              <a routerLink="/auth/forgot-password" class="auth-help auth-link">Forgot your password?</a>
            </label>
            <div class="form-error" *ngIf="submitError">{{ submitError }}</div>
            <div class="auth-actions">
              <button type="submit" class="primary-action" [disabled]="isSubmitting || form.invalid">
                {{ isSubmitting ? 'Signing in...' : 'Sign in' }}
              </button>
              <button type="button" class="auth-switch" (click)="setMode('code')">Email me a sign-in code instead</button>
              <a routerLink="/auth/register" class="auth-switch">Create an account</a>
            </div>
          </form>

          <form *ngIf="mode === 'code'" class="form-grid" [formGroup]="codeForm" (ngSubmit)="codeSent ? submitCode() : sendCode()">
            <label class="auth-field" [class.has-error]="showCodeError('email', 'required') || showCodeError('email', 'email')">
              <span class="auth-label">Email</span>
              <input class="auth-input" type="email" formControlName="email" placeholder="name@company.com" autocomplete="email" />
              <span class="auth-help auth-help-error" *ngIf="showCodeError('email', 'required')">Email is required.</span>
              <span class="auth-help auth-help-error" *ngIf="showCodeError('email', 'email')">Enter a valid email address.</span>
            </label>
            <label class="auth-field" *ngIf="codeSent" [class.has-error]="showCodeError('code', 'pattern')">
              <span class="auth-label">6-digit code</span>
              <input
                class="auth-input"
                type="text"
                inputmode="numeric"
                maxlength="6"
                formControlName="code"
                placeholder="123456"
                autocomplete="one-time-code"
              />
              <span class="auth-help" role="status">{{ codeMessage }}</span>
              <span class="auth-help auth-help-error" *ngIf="showCodeError('code', 'pattern')">Enter the 6 digits from the email.</span>
            </label>
            <div class="form-error" *ngIf="submitError">{{ submitError }}</div>
            <div class="auth-actions">
              <button
                type="submit"
                class="primary-action"
                [disabled]="isSubmitting || codeForm.controls.email.invalid || (codeSent && codeForm.controls.code.invalid)"
              >
                {{ isSubmitting ? 'Please wait...' : codeSent ? 'Sign in' : 'Email me a code' }}
              </button>
              <button type="button" class="auth-switch" *ngIf="codeSent" [disabled]="isSubmitting" (click)="sendCode()">
                Send a new code
              </button>
              <button type="button" class="auth-switch" (click)="setMode('password')">Sign in with a password instead</button>
            </div>
          </form>
        </section>
      </div>
    </div>
  `
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  mode: "password" | "code" = "password";
  isSubmitting = false;
  submitError = "";
  codeSent = false;
  codeMessage = "";

  readonly form = this.fb.group({
    email: ["", [Validators.required, Validators.email]],
    password: ["", [Validators.required]]
  });

  readonly codeForm = this.fb.nonNullable.group({
    email: ["", [Validators.required, Validators.email]],
    code: ["", [Validators.required, Validators.pattern(/^[0-9]{6}$/)]]
  });

  showError(controlName: "email" | "password", errorCode: string) {
    const control = this.form.get(controlName);
    return !!control && control.touched && control.hasError(errorCode);
  }

  showCodeError(controlName: "email" | "code", errorCode: string) {
    const control = this.codeForm.get(controlName);
    return !!control && control.touched && control.hasError(errorCode);
  }

  setMode(mode: "password" | "code") {
    this.mode = mode;
    this.submitError = "";
    // Carry the typed email over so the user does not have to enter it twice.
    const email = mode === "code" ? this.form.controls.email.value : this.codeForm.controls.email.value;
    if (email) {
      (mode === "code" ? this.codeForm.controls.email : this.form.controls.email).setValue(email);
    }
  }

  submit() {
    this.submitError = "";
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.authService
      .login(this.form.getRawValue() as { email: string; password: string })
      .pipe(finalize(() => (this.isSubmitting = false)))
      .subscribe({
        next: () => this.goToReturnUrl(),
        error: (error: HttpErrorResponse) => {
          this.submitError = error.error?.message ?? "Login failed. Please verify your email and password.";
        }
      });
  }

  sendCode() {
    this.submitError = "";
    const email = this.codeForm.controls.email;
    if (email.invalid) {
      email.markAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.authService
      .requestLoginCode(email.value)
      .pipe(finalize(() => (this.isSubmitting = false)))
      .subscribe({
        next: () => {
          this.codeSent = true;
          this.codeForm.controls.code.reset("");
          this.codeMessage = `If ${email.value} has an account, a code is on its way. It expires in 10 minutes.`;
        },
        error: (error: HttpErrorResponse) => {
          this.submitError = error.error?.message ?? "Could not send a code. Please try again.";
        }
      });
  }

  submitCode() {
    this.submitError = "";
    if (this.codeForm.invalid) {
      this.codeForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.authService
      .loginWithCode(this.codeForm.getRawValue())
      .pipe(finalize(() => (this.isSubmitting = false)))
      .subscribe({
        next: () => this.goToReturnUrl(),
        error: (error: HttpErrorResponse) => {
          this.submitError = error.error?.message ?? "That code did not work. Request a new one and try again.";
        }
      });
  }

  /** Only same-app paths are followed, so a crafted ?returnUrl= cannot send the user to another site. */
  private goToReturnUrl() {
    const returnUrl = this.route.snapshot.queryParamMap.get("returnUrl");
    // Browsers treat "//host" and "/\host" as other sites.
    this.router.navigateByUrl(returnUrl && /^\/(?![/\\])/.test(returnUrl) ? returnUrl : "/dashboard");
  }
}
