import { ComponentFixture, TestBed } from "@angular/core/testing";
import { DisconnectReason, RoomEvent } from "livekit-client";
import { SharedModule } from "../../shared/shared.module";
import { LiveKitCallComponent, TrackDirective } from "./livekit-call.component";

describe("LiveKitCallComponent", () => {
  let fixture: ComponentFixture<LiveKitCallComponent>;
  let call: LiveKitCallComponent;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent;

  beforeEach(() => {
    TestBed.configureTestingModule({ declarations: [LiveKitCallComponent, TrackDirective], imports: [SharedModule] });
    fixture = TestBed.createComponent(LiveKitCallComponent);
    call = fixture.componentInstance;
    call.url = "wss://calls.test";
    call.token = "pass";
  });

  it("says so when it cannot connect", async () => {
    const connect = spyOn(call.room, "connect").and.rejectWith(new Error("offline"));
    await settle();
    expect(connect).toHaveBeenCalledOnceWith("wss://calls.test", "pass");
    expect(text()).toContain("Could not connect");
  });

  it("keeps the call going without a camera, explains a takeover, and hangs up when removed", async () => {
    spyOn(call.room, "connect").and.resolveTo();
    const mic = spyOn(call.room.localParticipant, "setMicrophoneEnabled").and.resolveTo(undefined);
    spyOn(call.room.localParticipant, "setCameraEnabled").and.rejectWith(new Error("no camera"));
    const disconnect = spyOn(call.room, "disconnect").and.resolveTo();
    await settle();
    expect(mic).toHaveBeenCalledOnceWith(true);
    expect(text()).toContain("Could not use your camera");
    expect(text()).toContain("(you)");

    call.room.emit(RoomEvent.Disconnected, DisconnectReason.DUPLICATE_IDENTITY);
    fixture.detectChanges();
    expect(text()).toContain("from another tab or device");
    expect(text()).not.toContain("Mute");

    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });
});
