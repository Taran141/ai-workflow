import { Component, inject } from "@angular/core";
import { AuthService } from "../../core/services/auth.service";
import { AuthStateService } from "../../core/services/auth-state.service";
import { NotificationStoreService } from "../../core/services/notification-store.service";

@Component({
  selector: "app-shell",
  template: `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand-panel">
          <div class="brand-mark" aria-hidden="true">AW</div>
          <div class="brand">AI Workflow Cloud</div>
          <p class="brand-copy">Plan, assign, and monitor team workflows from one calm control center.</p>
        </div>

        <div class="user-badge" *ngIf="user$ | async as currentUser">
          <div class="user-avatar">{{ currentUser.name.charAt(0) }}</div>
          <div class="user-meta">
            <div class="user-meta-label">Workspace member</div>
            <strong>{{ currentUser.name }}</strong>
            <div>{{ currentUser.role | titlecase }}</div>
          </div>
        </div>

        <div class="sidebar-section-label">Navigation</div>
        <nav class="nav-group">
          <a routerLink="/dashboard" routerLinkActive="active" class="nav-link">
            <mat-icon>space_dashboard</mat-icon>
            <span>Dashboard</span>
          </a>
          <a routerLink="/workflows" routerLinkActive="active" class="nav-link">
            <mat-icon>account_tree</mat-icon>
            <span>Workflow Builder</span>
          </a>
          <a routerLink="/meetings" routerLinkActive="active" class="nav-link">
            <mat-icon>videocam</mat-icon>
            <span>Meetings</span>
          </a>
          <a routerLink="/notifications" routerLinkActive="active" class="nav-link">
            <mat-icon>notifications</mat-icon>
            <span>Notifications</span>
            <span class="nav-badge" *ngIf="unread$ | async as unread" [attr.aria-label]="unread + ' unread'">{{ unread }}</span>
          </a>
          <a routerLink="/users" routerLinkActive="active" class="nav-link">
            <mat-icon>group</mat-icon>
            <span>People</span>
          </a>
          <a routerLink="/activity" routerLinkActive="active" class="nav-link">
            <mat-icon>history</mat-icon>
            <span>Activity Logs</span>
          </a>
        </nav>

        <div class="sidebar-footer">
          <div class="sidebar-tip">
            <mat-icon>tips_and_updates</mat-icon>
            <span>Start by creating a workflow from a short natural-language prompt.</span>
          </div>
          <button mat-stroked-button color="accent" (click)="logout()">Logout</button>
        </div>
      </aside>
      <main class="content">
        <div class="verify-banner" *ngIf="(user$ | async)?.emailVerified === false">
          <mat-icon>mark_email_unread</mat-icon>
          <span>Confirm your email address to receive notifications by email. Check your inbox for the link.</span>
          <button mat-stroked-button type="button" (click)="resendVerification()" [disabled]="resendState !== 'idle'">
            {{ resendState === 'sent' ? 'Email sent' : resendState === 'sending' ? 'Sending...' : 'Resend email' }}
          </button>
        </div>
        <router-outlet></router-outlet>
      </main>
      <!-- Phone-only navigation; replaces the sidebar below 640px. -->
      <nav class="tab-bar" aria-label="Main">
        <a routerLink="/dashboard" routerLinkActive="active" ariaCurrentWhenActive="page">
          <mat-icon>space_dashboard</mat-icon><span>Home</span>
        </a>
        <a routerLink="/workflows" routerLinkActive="active" ariaCurrentWhenActive="page">
          <mat-icon>account_tree</mat-icon><span>Workflows</span>
        </a>
        <a routerLink="/meetings" routerLinkActive="active" ariaCurrentWhenActive="page">
          <mat-icon>videocam</mat-icon><span>Meetings</span>
        </a>
        <a routerLink="/notifications" routerLinkActive="active" ariaCurrentWhenActive="page">
          <span class="tab-icon">
            <mat-icon>notifications</mat-icon>
            <span class="tab-badge" *ngIf="unread$ | async as unread">{{ unread }}</span>
          </span>
          <span>Alerts</span>
        </a>
        <a routerLink="/more" routerLinkActive="active" ariaCurrentWhenActive="page">
          <mat-icon>more_horiz</mat-icon><span>More</span>
        </a>
      </nav>
    </div>
  `
})
export class ShellComponent {
  private readonly authState = inject(AuthStateService);
  readonly user$ = this.authState.user$;
  private readonly notificationStore = inject(NotificationStoreService);
  readonly unread$ = this.notificationStore.unreadCount$;
  resendState: "idle" | "sending" | "sent" = "idle";

  constructor(private readonly authService: AuthService) {
    // Feeds the Alerts badge on every page; the socket keeps it current afterwards.
    this.notificationStore.loadUnreadCount();
  }

  logout() {
    this.authService.logout();
  }

  resendVerification() {
    this.resendState = "sending";
    this.authService.resendVerification().subscribe({
      next: () => (this.resendState = "sent"),
      error: () => (this.resendState = "idle")
    });
  }
}
