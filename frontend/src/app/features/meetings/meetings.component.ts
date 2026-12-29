import { Component, OnInit, inject } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormBuilder, Validators } from "@angular/forms";
import { MatSnackBar } from "@angular/material/snack-bar";
import { User } from "../../core/models/auth.models";
import { Meeting, NotificationItem } from "../../core/models/workflow.models";
import { ApiService } from "../../core/services/api.service";
import { AuthStateService } from "../../core/services/auth-state.service";
import { SocketService } from "../../core/services/socket.service";
import { UserDirectoryService } from "../../core/services/user-directory.service";

// Rooms open 10 minutes early so people can check their camera and mic.
const JOIN_EARLY_MS = 10 * 60_000;

@Component({
  selector: "app-meetings",
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">Meetings</h1>
        <p class="page-subtitle">Schedule a call with your team. Everyone invited gets a notification and a Join button.</p>
      </div>
    </div>

    <div class="surface-card panel meetings-schedule">
      <div class="panel-heading">
        <div>
          <h3>Schedule a meeting</h3>
          <p>Each meeting gets its own private video room.</p>
        </div>
      </div>

      <form class="form-grid" [formGroup]="form" (ngSubmit)="schedule()">
        <div class="grid grid-3">
          <label class="auth-field">
            <span class="auth-label">Title</span>
            <input class="auth-input" type="text" formControlName="title" placeholder="Weekly sync" />
          </label>
          <label class="auth-field">
            <span class="auth-label">Starts at</span>
            <input class="auth-input" type="datetime-local" formControlName="startsAt" />
          </label>
          <label class="auth-field">
            <span class="auth-label">Duration</span>
            <select class="auth-input auth-select" formControlName="durationMinutes">
              <option *ngFor="let minutes of durations" [ngValue]="minutes">{{ minutes }} minutes</option>
            </select>
          </label>
        </div>

        <fieldset class="invite-list">
          <legend class="auth-label">Invite people</legend>
          <label class="invite-option" *ngFor="let user of invitableUsers">
            <input type="checkbox" [checked]="isInvited(user._id)" (change)="toggleInvite(user._id, $any($event.target).checked)" />
            <span>{{ user.name }} <small>{{ user.email }}</small></span>
          </label>
          <p class="auth-help" *ngIf="invitableUsers.length === 0">No teammates to invite yet.</p>
        </fieldset>

        <label class="auth-field">
          <span class="auth-label">Agenda (optional)</span>
          <textarea class="auth-input workflow-textarea compact-textarea" rows="3" formControlName="description"></textarea>
        </label>

        <div class="task-create-actions">
          <button type="submit" class="primary-action task-submit-button" [disabled]="form.invalid || isSaving">
            {{ isSaving ? 'Scheduling...' : 'Schedule meeting' }}
          </button>
        </div>
      </form>
    </div>

    <div class="surface-card panel meetings-upcoming">
      <div class="panel-heading">
        <div>
          <h3>Upcoming</h3>
          <p>{{ isAdmin ? "Everyone's meetings: admins see all of them." : 'Meetings you organize or are invited to.' }}</p>
        </div>
        <div class="status-pill">{{ meetings.length }} {{ meetings.length === 1 ? 'meeting' : 'meetings' }}</div>
      </div>

      <div class="empty-state" *ngIf="meetings.length === 0">
        <mat-icon>event</mat-icon>
        <strong>No upcoming meetings</strong>
        <p>Schedule one above and it will show up here for everyone you invite.</p>
      </div>

      <div class="workflow-row meeting-row" *ngFor="let meeting of meetings">
        <div class="meeting-main">
          <div class="date-tile" aria-hidden="true">
            <span>{{ meeting.startsAt | date: 'MMM' }}</span>
            <strong>{{ meeting.startsAt | date: 'd' }}</strong>
          </div>
          <div class="row-stack">
            <strong>{{ meeting.title }}</strong>
            <div>{{ meeting.startsAt | date: 'EEE, MMM d, y, h:mm a' }} · {{ meeting.durationMinutes }} min</div>
            <small>Organized by {{ nameOf(meeting.createdBy) }} · with {{ attendeeNames(meeting) }}</small>
            <small class="keep-lines" *ngIf="meeting.description">{{ meeting.description }}</small>
          </div>
        </div>
        <div class="toolbar-actions meeting-actions">
          <ng-container [ngSwitch]="stateOf(meeting)">
            <a *ngSwitchCase="'open'" mat-flat-button color="primary" [href]="meeting.joinUrl" target="_blank" rel="noopener">
              <mat-icon>videocam</mat-icon> Join
            </a>
            <span *ngSwitchCase="'soon'" class="status-pill">Join opens 10 min before</span>
            <span *ngSwitchCase="'ended'" class="status-pill">Ended</span>
          </ng-container>
          <button *ngIf="canCancel(meeting)" mat-button color="warn" (click)="cancel(meeting)">Cancel</button>
        </div>
      </div>
    </div>
  `
})
export class MeetingsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly authState = inject(AuthStateService);
  readonly isAdmin = this.authState.user?.role === "admin";
  private readonly userDirectory = inject(UserDirectoryService);
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);

  readonly durations = [15, 30, 45, 60, 90, 120];
  meetings: Meeting[] = [];
  users: User[] = [];
  isSaving = false;

  readonly form = this.fb.nonNullable.group({
    // At least 2 characters, not counting spaces around them (the server trims).
    title: ["", [Validators.required, Validators.pattern(/\S[\s\S]*\S/)]],
    startsAt: ["", [Validators.required]],
    durationMinutes: [30],
    attendees: [[] as string[]],
    description: [""]
  });

  get invitableUsers() {
    return this.users.filter((user) => user._id !== this.authState.user?._id);
  }

  constructor() {
    // Being invited, or a meeting being cancelled, arrives as a notification.
    inject(SocketService)
      .on<{ notification: NotificationItem }>("notification-created")
      .pipe(takeUntilDestroyed())
      .subscribe(({ notification }) => {
        if (notification.metadata?.meetingId) this.load();
      });
  }

  ngOnInit() {
    this.userDirectory.list().subscribe((users) => (this.users = users));
    this.load();
  }

  schedule() {
    const raw = this.form.getRawValue();
    if (Date.parse(raw.startsAt) < Date.now()) {
      this.snackBar.open("Pick a start time in the future.", "Dismiss", { duration: 3000 });
      return;
    }
    const clash = this.findClash(Date.parse(raw.startsAt), raw.durationMinutes);
    if (clash && !confirm(`You already have "${clash.title}" at that time. Schedule this one too?`)) return;
    this.isSaving = true;
    this.api
      .post<Meeting>("/meetings", {
        title: raw.title,
        // datetime-local has no timezone; Date reads it as the user's local time.
        startsAt: new Date(raw.startsAt).toISOString(),
        durationMinutes: raw.durationMinutes,
        attendees: raw.attendees,
        ...(raw.description ? { description: raw.description } : {})
      })
      .subscribe({
        next: () => {
          this.isSaving = false;
          this.form.reset();
          this.load();
          this.snackBar.open("Meeting scheduled.", "Dismiss", { duration: 3000 });
        },
        error: () => (this.isSaving = false)
      });
  }

  cancel(meeting: Meeting) {
    if (!confirm(`Cancel "${meeting.title}"? Everyone invited will be notified.`)) return;
    this.api.delete<void>(`/meetings/${meeting._id}`).subscribe(() => {
      this.load();
      this.snackBar.open("Meeting cancelled.", "Dismiss", { duration: 3000 });
    });
  }

  canCancel(meeting: Meeting) {
    const user = this.authState.user;
    return user?.role === "admin" || meeting.createdBy === user?._id;
  }

  stateOf(meeting: Meeting): "soon" | "open" | "ended" {
    const start = Date.parse(meeting.startsAt);
    const now = Date.now();
    if (now > start + meeting.durationMinutes * 60_000) return "ended";
    return now >= start - JOIN_EARLY_MS ? "open" : "soon";
  }

  nameOf(userId: string) {
    return userId === this.authState.user?._id ? "you" : (this.users.find((user) => user._id === userId)?.name ?? "a teammate");
  }

  attendeeNames(meeting: Meeting) {
    return meeting.attendees.length ? meeting.attendees.map((id) => this.nameOf(id)).join(", ") : "no one else yet";
  }

  isInvited(userId: string) {
    return this.form.controls.attendees.value.includes(userId);
  }

  toggleInvite(userId: string, invited: boolean) {
    const current = this.form.controls.attendees.value.filter((id) => id !== userId);
    this.form.controls.attendees.setValue(invited ? [...current, userId] : current);
  }

  /** One of this user's own meetings (admins see everyone's) that overlaps the given time. */
  private findClash(start: number, minutes: number) {
    const userId = this.authState.user?._id ?? "";
    return this.meetings.find((meeting) => {
      const otherStart = Date.parse(meeting.startsAt);
      const isMine = meeting.createdBy === userId || meeting.attendees.includes(userId);
      return isMine && otherStart < start + minutes * 60_000 && start < otherStart + meeting.durationMinutes * 60_000;
    });
  }

  private load() {
    this.api.get<{ items: Meeting[] }>("/meetings", { limit: 100 }).subscribe((response) => (this.meetings = response.items));
  }
}
