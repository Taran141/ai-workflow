import { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { MeetingService } from "../services/meeting.service";

const meetingService = new MeetingService();

export class MeetingController {
  async list(req: Request, res: Response) {
    const meetings = await meetingService.list({
      actor: req.user!,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined
    });
    res.status(StatusCodes.OK).json(meetings);
  }

  async create(req: Request, res: Response) {
    const meeting = await meetingService.create(req.body, req.user!);
    res.status(StatusCodes.CREATED).json(meeting);
  }

  async join(req: Request, res: Response) {
    res.status(StatusCodes.OK).json(await meetingService.join(req.params.id as string, req.user!));
  }

  async cancel(req: Request, res: Response) {
    await meetingService.cancel(req.params.id as string, req.user!);
    res.status(StatusCodes.NO_CONTENT).send();
  }
}
