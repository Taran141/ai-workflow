import { randomBytes } from "crypto";
import { StatusCodes } from "http-status-codes";
import { DomainEvents } from "../constants/events";
import { MeetingRepository } from "../repositories/meeting.repository";
import { UserRepository } from "../repositories/user.repository";
import { AppError } from "../utils/AppError";
import { buildPagination } from "../utils/pagination";
import { unique } from "../utils/text";
import { CreateMeetingInput } from "../validators/meeting.validator";
import { eventBus } from "./eventBus.service";

type Actor = Express.UserPayload;

const MAX_DURATION_MS = 480 * 60_000;

export class MeetingService {
  constructor(
    private readonly meetingRepository = new MeetingRepository(),
    private readonly userRepository = new UserRepository()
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

    const meeting = await this.meetingRepository.create({
      title: payload.title,
      description: payload.description,
      startsAt: new Date(payload.startsAt),
      durationMinutes: payload.durationMinutes,
      createdBy: actor.userId,
      attendees,
      // meet.jit.si redirects rooms whose name starts with "flow" to its home page, so don't start with that.
      joinUrl: `https://meet.jit.si/WorkflowMeeting-${randomBytes(12).toString("hex")}`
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

  async cancel(id: string, actor: Actor) {
    const meeting = await this.meetingRepository.findById(id);
    const isOrganizer = meeting?.createdBy.toString() === actor.userId;
    const isAttendee = meeting?.attendees.some((userId) => userId.toString() === actor.userId);
    if (!meeting || (!isOrganizer && !isAttendee && actor.role !== "admin")) {
      throw new AppError(StatusCodes.NOT_FOUND, "Meeting not found");
    }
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
}
