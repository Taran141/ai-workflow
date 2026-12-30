import { randomBytes } from "crypto";
import { StatusCodes } from "http-status-codes";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { AppError } from "../utils/AppError";

// The organizer waits for this while the meeting is being saved.
const DAILY_TIMEOUT_MS = 10_000;
// A call that runs over can still be rejoined for a while.
const REJOIN_GRACE_MS = 60 * 60_000;

export class VideoRoomService {
  /** Creates the room for a call and returns its link; the random name is what keeps outsiders out. */
  async create(endsAt: Date): Promise<string> {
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
}
