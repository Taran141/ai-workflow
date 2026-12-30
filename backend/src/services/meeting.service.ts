import { StatusCodes } from "http-status-codes";
import { DomainEvents } from "../constants/events";
import { MeetingRepository } from "../repositories/meeting.repository";
import { UserRepository } from "../repositories/user.repository";
import { AppError } from "../utils/AppError";
import { buildPagination } from "../utils/pagination";
import { unique } from "../utils/text";
import { CreateMeetingInput } from "../validators/meeting.validator";
import { eventBus } from "./eventBus.service";
import { VideoRoomService } from "./videoRoom.service";

type Actor = Express.UserPayload;

const MAX_DURATION_MS = 480 * 60_000;

export class MeetingService {
  constructor(
    private readonly meetingRepository = new MeetingRepository(),
    private readonly userRepository = new UserRepository(),
    private readonly videoRoomService = new VideoRoomService()
  ) {}

  /** Meetings you organize or are invited to (admins see all) that may not have ended yet, soonest first. */
  async list(query: { actor: Actor; page?: number; limit?: number }) {
    const { skip, page, limit } = buildPagination(query.page, query.limit);
    // shortcut: uses the longest allowed duration, so a short meeting stays listed up to 8h after it ends; the page shows it as ended.
    const filter: Record<string, unknown> = { startsAt: { $gte: new Date(Date.now() - MAX_DURATION_MS) } };
    if (query.actor.role !== "admin") {
      filter.$or = [{ createdBy: query.actor.userId }, { attendees: query.actor.userId }];
    }
    const [items, total] = await Promise.all([
      this.meetingRepository.findMany(filter, skip, limit),
      this.meetingRepository.count(filter)
    ]);
    return { items, meta: { page, limit, total } };
  }

  async create(payload: CreateMeetingInput, actor: Actor) {
    const attendees = unique(payload.attendees).filter((userId) => userId !== actor.userId);
    if (attendees.length && (await this.userRepository.findManyByIds(attendees)).length !== attendees.length) {
      throw new AppError(StatusCodes.BAD_REQUEST, "One or more attendees do not exist");
    }

    const startsAt = new Date(payload.startsAt);
    const meeting = await this.meetingRepository.create({
      title: payload.title,
      description: payload.description,
      startsAt,
      durationMinutes: payload.durationMinutes,
      createdBy: actor.userId,
      attendees,
      joinUrl: await this.videoRoomService.create(new Date(startsAt.getTime() + payload.durationMinutes * 60_000))
    });

    eventBus.emit(DomainEvents.MEETING_SCHEDULED, {
      meetingId: meeting._id.toString(),
      actorId: actor.userId,
      title: meeting.title,
      startsAt: meeting.startsAt.toISOString(),
      durationMinutes: meeting.durationMinutes,
      joinUrl: meeting.joinUrl,
      attendees
    });
    return meeting;
  }

  /** What the browser needs to enter the meeting's LiveKit call. */
  async join(id: string, actor: Actor) {
    const { meeting } = await this.getVisible(id, actor);
    const [user] = await this.userRepository.findManyByIds([actor.userId]);
    return this.videoRoomService.createPass(
      { id, startsAt: meeting.startsAt, durationMinutes: meeting.durationMinutes },
      { id: actor.userId, name: user?.name ?? "Teammate" }
    );
  }

  async cancel(id: string, actor: Actor) {
    const { meeting, isOrganizer } = await this.getVisible(id, actor);
    if (!isOrganizer && actor.role !== "admin") {
      throw new AppError(StatusCodes.FORBIDDEN, "Only the organizer or an admin can cancel this meeting");
    }

    await this.meetingRepository.delete(id);
    eventBus.emit(DomainEvents.MEETING_CANCELLED, {
      meetingId: id,
      actorId: actor.userId,
      title: meeting.title,
      startsAt: meeting.startsAt.toISOString(),
      attendees: unique([meeting.createdBy.toString(), ...meeting.attendees.map(String)])
    });
  }

  /** The meeting, if this person organizes it, is invited or is an admin; "not found" for anyone else. */
  private async getVisible(id: string, actor: Actor) {
    const meeting = await this.meetingRepository.findById(id);
    const isOrganizer = meeting?.createdBy.toString() === actor.userId;
    const isAttendee = meeting?.attendees.some((userId) => userId.toString() === actor.userId);
    if (!meeting || (!isOrganizer && !isAttendee && actor.role !== "admin")) {
      throw new AppError(StatusCodes.NOT_FOUND, "Meeting not found");
    }
    return { meeting, isOrganizer };
  }
}
