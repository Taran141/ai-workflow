import { randomBytes } from "crypto";
import { StatusCodes } from "http-status-codes";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { AppError } from "../utils/AppError";

// The organizer waits for this while the meeting is being saved.
const DAILY_TIMEOUT_MS = 10_000;
// Matches the Join button, which opens 10 minutes early; the extra minute allows for clock drift.
const JOIN_EARLY_MS = 11 * 60_000;
// A call that runs over can still be rejoined for a while.
const REJOIN_GRACE_MS = 60 * 60_000;

export class VideoRoomService {
  /**
   * Creates the room for a call and returns its link. LiveKit calls open on the Meetings page and need a pass;
   * for the others, the random name is what keeps outsiders out.
   */
  async create(endsAt: Date): Promise<string> {
    if (env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET) return `${env.FRONTEND_URL}/meetings`;

    // meet.jit.si redirects rooms whose name starts with "flow" to its home page, so don't start with that.
    const name = `WorkflowMeeting-${randomBytes(12).toString("hex")}`;
    if (!env.DAILY_API_KEY) return `https://meet.jit.si/${name}`;

    try {
      const response = await fetch("https://api.daily.co/v1/rooms", {
        method: "POST",
        headers: { authorization: `Bearer ${env.DAILY_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ name, properties: { exp: Math.floor((endsAt.getTime() + REJOIN_GRACE_MS) / 1000) } }),
        signal: AbortSignal.timeout(DAILY_TIMEOUT_MS)
      });
      if (!response.ok) throw new Error(`Daily rejected the room (${response.status}): ${await response.text()}`);
      return ((await response.json()) as { url: string }).url;
    } catch (error) {
      logger.error("Could not create a video room", error);
      throw new AppError(StatusCodes.BAD_GATEWAY, "Could not create the video room. Please try again.");
    }
  }

  /** A short-lived pass into one meeting's LiveKit room. Callers must check that this person may join. */
  createPass(meeting: { id: string; startsAt: Date; durationMinutes: number }, user: { id: string; name: string }) {
    const { LIVEKIT_URL: url, LIVEKIT_API_KEY: issuer, LIVEKIT_API_SECRET: secret } = env;
    if (!url || !issuer || !secret) {
      throw new AppError(StatusCodes.SERVICE_UNAVAILABLE, "Video calls are not set up on this server");
    }
    const start = meeting.startsAt.getTime();
    const end = start + meeting.durationMinutes * 60_000 + REJOIN_GRACE_MS;
    if (Date.now() < start - JOIN_EARLY_MS || Date.now() > end) {
      throw new AppError(StatusCodes.CONFLICT, "This meeting is not open right now");
    }
    // Only connecting needs a valid pass; LiveKit keeps people who are already in the call connected.
    const token = jwt.sign({ name: user.name, video: { roomJoin: true, room: meeting.id } }, secret, {
      issuer,
      subject: user.id,
      expiresIn: "10m"
    });
    return { url, token };
  }
}
