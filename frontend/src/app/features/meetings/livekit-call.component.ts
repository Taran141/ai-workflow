import { Component, Directive, ElementRef, Input, NgZone, OnChanges, OnDestroy, OnInit, inject } from "@angular/core";
import { DisconnectReason, Participant, Room, RoomEvent, Track } from "livekit-client";

interface Tile {
  id: string;
  name: string;
  isLocal: boolean;
  isMuted: boolean;
  video?: Track;
  audio?: Track;
}

/** Plays a LiveKit track in the video or audio element it is put on. */
@Directive({ selector: "[appTrack]" })
export class TrackDirective implements OnChanges, OnDestroy {
  @Input({ required: true }) appTrack!: Track;
  private readonly element = inject<ElementRef<HTMLMediaElement>>(ElementRef).nativeElement;
  private attached?: Track;

  ngOnChanges() {
    this.ngOnDestroy();
    this.attached = this.appTrack;
    this.attached.attach(this.element);
  }

  ngOnDestroy() {
    this.attached?.detach(this.element);
  }
}

/** One LiveKit call: joins when it appears, hangs up when it is removed. */
@Component({
  selector: "app-livekit-call",
  template: `
    <p class="call-status" role="status">{{ status }}</p>

    <div class="call-tiles">
      <div class="call-tile" *ngFor="let tile of tiles; trackBy: tileId">
        <video *ngIf="tile.video as video; else noVideo" [appTrack]="video" [class.mirrored]="tile.isLocal" autoplay playsinline [muted]="true"></video>
        <ng-template #noVideo><mat-icon aria-hidden="true">person</mat-icon></ng-template>
        <audio *ngIf="tile.audio as audio" [appTrack]="audio" autoplay></audio>
        <span class="call-name">
          {{ tile.name }}{{ tile.isLocal ? ' (you)' : '' }}{{ tile.isMuted ? ' · muted' : '' }}
        </span>
      </div>
    </div>

    <div class="call-controls" *ngIf="connected">
      <button *ngIf="!room.canPlaybackAudio" type="button" mat-flat-button color="primary" (click)="room.startAudio()">Turn on sound</button>
      <button type="button" mat-stroked-button [disabled]="busy" (click)="toggle('microphone')">
        <mat-icon>{{ room.localParticipant.isMicrophoneEnabled ? 'mic' : 'mic_off' }}</mat-icon>
        {{ room.localParticipant.isMicrophoneEnabled ? 'Mute' : 'Unmute' }}
      </button>
      <button type="button" mat-stroked-button [disabled]="busy" (click)="toggle('camera')">
        <mat-icon>{{ room.localParticipant.isCameraEnabled ? 'videocam' : 'videocam_off' }}</mat-icon>
        {{ room.localParticipant.isCameraEnabled ? 'Turn camera off' : 'Turn camera on' }}
      </button>
    </div>
  `
})
export class LiveKitCallComponent implements OnInit, OnDestroy {
  @Input({ required: true }) url!: string;
  @Input({ required: true }) token!: string;

  private readonly zone = inject(NgZone);
  // Sends and receives only as much video as the tiles on screen need.
  readonly room = new Room({ adaptiveStream: true, dynacast: true });
  tiles: Tile[] = [];
  status = "Connecting...";
  connected = false;
  busy = false;
  private left = false;

  async ngOnInit() {
    // WebRTC callbacks arrive outside Angular's zone.
    const refresh = () => this.zone.run(() => this.refresh());
    for (const event of [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.AudioPlaybackStatusChanged
    ]) {
      this.room.on(event, refresh);
    }
    this.room
      .on(RoomEvent.Reconnecting, () => this.zone.run(() => (this.status = "Connection lost. Reconnecting...")))
      .on(RoomEvent.Reconnected, () => this.zone.run(() => (this.status = "")))
      .on(RoomEvent.Disconnected, (reason) => this.zone.run(() => this.ended(reason)));

    try {
      await this.room.connect(this.url, this.token);
    } catch {
      this.status = "Could not connect to the call. Leave and join again.";
      return;
    }
    if (this.left) return;
    this.connected = true;
    this.status = "";
    this.refresh();
    // One at a time, so someone without a camera can still talk.
    await this.toggle("microphone");
    if (!this.left) await this.toggle("camera");
  }

  ngOnDestroy() {
    this.left = true;
    void this.room.disconnect();
  }

  async toggle(device: "microphone" | "camera") {
    const me = this.room.localParticipant;
    this.busy = true;
    try {
      if (device === "microphone") await me.setMicrophoneEnabled(!me.isMicrophoneEnabled);
      else await me.setCameraEnabled(!me.isCameraEnabled);
      if (this.connected) this.status = "";
    } catch {
      if (this.connected) this.status = `Could not use your ${device}. Check that it is connected and allowed in your browser.`;
    } finally {
      this.busy = false;
      this.refresh();
    }
  }

  tileId(_index: number, tile: Tile) {
    return tile.id;
  }

  private ended(reason?: DisconnectReason) {
    this.connected = false;
    this.tiles = [];
    this.status =
      reason === DisconnectReason.DUPLICATE_IDENTITY
        ? "You joined this call from another tab or device."
        : "The call was disconnected. Leave and join again.";
  }

  private refresh() {
    if (!this.connected) return;
    this.tiles = [this.room.localParticipant, ...this.room.remoteParticipants.values()].map((person) => this.tileFor(person));
  }

  private tileFor(person: Participant): Tile {
    const camera = person.getTrackPublication(Track.Source.Camera);
    return {
      id: person.sid,
      name: person.name || "Teammate",
      isLocal: person.isLocal,
      isMuted: !person.isMicrophoneEnabled,
      video: camera?.isMuted ? undefined : camera?.track,
      // Never play your own microphone back to you.
      audio: person.isLocal ? undefined : person.getTrackPublication(Track.Source.Microphone)?.track
    };
  }
}
