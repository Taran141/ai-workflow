import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { Subject } from "rxjs";
import { testUser } from "../../../testing/test-user";
import { Meeting } from "../../core/models/workflow.models";
import { AuthStateService } from "../../core/services/auth-state.service";
import { SocketService } from "../../core/services/socket.service";
import { SharedModule } from "../../shared/shared.module";
import { MeetingsComponent } from "./meetings.component";

describe("MeetingsComponent", () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<MeetingsComponent>;
  let component: MeetingsComponent;
  let notified: Subject<unknown>;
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
    notified = new Subject();
    TestBed.configureTestingModule({
      declarations: [MeetingsComponent],
      imports: [SharedModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: SocketService, useValue: { on: () => notified } }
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

  it("reloads when an invitation arrives, not for other notifications", () => {
    notified.next({ notification: { metadata: { workflowId: "w1" } } });
    httpTesting.expectNone((req) => req.url === "/api/meetings");
    notified.next({ notification: { metadata: { meetingId: "m3" } } });
    answerList([]);
    expect(component.meetings).toEqual([]);
  });
});
