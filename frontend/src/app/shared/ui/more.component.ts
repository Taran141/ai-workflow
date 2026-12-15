import { Component, inject } from "@angular/core";
import { AuthService } from "../../core/services/auth.service";
import { AuthStateService } from "../../core/services/auth-state.service";

// Phone "More" tab: the sidebar items that don't fit in the bottom tab bar.
@Component({
  selector: "app-more",
  template: `
    <div class="more-page">
      <h1 class="mobile-title">More</h1>

      <section class="more-card more-profile" *ngIf="user$ | async as user">
        <div class="user-avatar" aria-hidden="true">{{ user.name.charAt(0) }}</div>
        <div class="more-profile-meta">
          <strong>{{ user.name }}</strong>
          <span>{{ user.email }}</span>
          <span class="more-role">{{ user.role | titlecase }}</span>
        </div>
      </section>

      <nav class="more-card more-links" aria-label="More">
        <a routerLink="/users">
          <span class="more-link-icon"><mat-icon>group</mat-icon></span>
          <span class="more-link-text"><strong>People</strong><small>Members, roles and contact details</small></span>
          <mat-icon class="more-chevron">chevron_right</mat-icon>
        </a>
        <a routerLink="/activity">
          <span class="more-link-icon"><mat-icon>history</mat-icon></span>
          <span class="more-link-text"><strong>Activity Logs</strong><small>Audit trail of workflow and task events</small></span>
          <mat-icon class="more-chevron">chevron_right</mat-icon>
        </a>
      </nav>

      <div class="more-tip">
        <mat-icon>tips_and_updates</mat-icon>
        <span>Start by creating a workflow from a short natural-language prompt.</span>
      </div>

      <button type="button" class="more-logout" (click)="logout()">Logout</button>
    </div>
  `
})
export class MoreComponent {
  readonly user$ = inject(AuthStateService).user$;
  private readonly authService = inject(AuthService);

  logout() {
    this.authService.logout();
  }
}
