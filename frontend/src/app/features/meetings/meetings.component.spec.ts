import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { Component, Input } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { NEVER, Subject } from "rxjs";
import { testUser } from "../../../testing/test-user";
import { Meeting } from "../../core/models/workflow.models";
import { AuthStateService } from "../../core/services/auth-state.service";
import { SocketService } from "../../core/services/socket.service";
import { SharedModule } from "../../shared/shared.module";
import { MeetingsComponent } from "./meetings.component";

@Component({ selector: "app-livekit-call", template: "{{ url }} {{ token }}" })
class StubCallComponent {
  @Input() url = "";
  @Input() token = "";
}

describe("MeetingsComponent", () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<MeetingsComponent>;
  let component: MeetingsComponent;
  let changed: Subject<unknown>;
  let ask: jasmine.Spy;

  const meeting = (overrides: Partial<Meeting>): Meeting => ({
    _id: "m1",
    title: "Kickoff",
    startsAt: new Date(2099, 0, 5, 10, 0).toISOString(),
    durationMinutes: 30,
    createdBy: "other",
    attendees: ["me"],
    joinUrl: "https://example.test/room",
    ...overrides
  });
  const answerList = (items: Meeting[]) =>
    httpTesting.expectOne((req) => req.method === "GET" && req.url === "/api/meetings").flush({ items });
  const scheduleAt = (time: string) => {
    ask.calls.reset();
    component.form.patchValue({ title: "New one", startsAt: `2099-01-05T${time}`, durationMinutes: 30 });
    component.schedule();
  };

  beforeEach(() => {
    changed = new Subject();
    TestBed.configureTestingModule({
      declarations: [MeetingsComponent, StubCallComponent],
      imports: [SharedModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: SocketService, useValue: { on: (name: string) => (name === "meetings-updated" ? changed : NEVER) } }
      ]
    });
    TestBed.inject(AuthStateService).setSession("token", testUser({ _id: "me" }));
    ask = spyOn(window, "confirm").and.returnValue(false);
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MeetingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpTesting.expectOne("/api/users").flush({ items: [] });
    answerList([meeting({}), meeting({ _id: "m2", startsAt: new Date(2099, 0, 5, 14, 0).toISOString(), attendees: [] })]);
  });

  afterEach(() => {
    localStorage.clear();
    httpTesting.verify();
  });

  it("asks before double-booking this user, but not for back-to-back or other people's meetings", () => {
    scheduleAt("10:15");
    expect(ask).toHaveBeenCalledTimes(1);
    httpTesting.expectNone("/api/meetings");

    for (const free of ["10:30", "09:30", "14:00"]) {
      scheduleAt(free);
      expect(ask).not.toHaveBeenCalled();
      httpTesting.expectOne("/api/meetings").flush({}, { status: 500, statusText: "Error" });
    }
  });

  it("reloads when someone schedules or cancels a meeting this person can see", () => {
    changed.next({ meetingId: "m3" });
    answerList([]);
    expect(component.meetings).toEqual([]);
  });

  it("opens Daily calls inside the app, keeps them open while the list reloads, and hangs up on Leave", () => {
    const page: HTMLElement = fixture.nativeElement;
    const now = new Date().toISOString();
    changed.next({});
    answerList([meeting({ startsAt: now, joinUrl: "https://team.daily.co/room" })]);
    fixture.detectChanges();

    page.querySelector<HTMLButtonElement>(".meeting-actions button")!.click();
    fixture.detectChanges();
    const frame = page.querySelector("iframe")!;
    expect(frame.src).toBe("https://team.daily.co/room");

    changed.next({});
    answerList([]);
    fixture.detectChanges();
    expect(page.querySelector("iframe")).toBe(frame);

    page.querySelector<HTMLButtonElement>(".call-window button")!.click();
    fixture.detectChanges();
    expect(page.querySelector("iframe")).toBeNull();
  });

  it("joins LiveKit calls with a pass from the server, and hangs up on Leave", () => {
    const page: HTMLElement = fixture.nativeElement;
    changed.next({});
    answerList([meeting({ startsAt: new Date().toISOString(), joinUrl: "https://app.test/meetings" })]);
    fixture.detectChanges();

    page.querySelector<HTMLButtonElement>(".meeting-actions button")!.click();
    httpTesting.expectOne({ method: "POST", url: "/api/meetings/m1/join" }).flush({ url: "wss://calls.test", token: "pass" });
    fixture.detectChanges();
    expect(page.querySelector("app-livekit-call")!.textContent).toBe("wss://calls.test pass");

    page.querySelector<HTMLButtonElement>(".call-window header button")!.click();
    fixture.detectChanges();
    expect(page.querySelector("app-livekit-call")).toBeNull();
  });

  it("opens any other link in a new tab, even one that only looks like Daily", () => {
    changed.next({});
    answerList([meeting({ startsAt: new Date().toISOString(), joinUrl: "https://evil.test/team.daily.co/" })]);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(".meeting-actions a")!;
    expect(link.href).toBe("https://evil.test/team.daily.co/");
    expect(link.target).toBe("_blank");
  });
});
