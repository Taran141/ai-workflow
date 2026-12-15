import { z } from "zod";
import { objectIdSchema } from "./common.validator";

export const createMeetingSchema = z.object({
  body: z.object({
    title: z.string().trim().min(2).max(200),
    description: z.string().max(2000).optional(),
    // A minute of slack so a meeting set for "now" is not rejected by clock drift.
    startsAt: z.string().refine((value) => Date.parse(value) > Date.now() - 60_000, "Start time must be a valid time in the future"),
    durationMinutes: z.number().int().min(5).max(480).default(30),
    attendees: z.array(objectIdSchema).max(50).default([])
  })
});

export type CreateMeetingInput = z.infer<typeof createMeetingSchema>["body"];
