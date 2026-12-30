import { Schema, Types, model } from "mongoose";

export interface MeetingDocument {
  _id: string;
  title: string;
  description?: string;
  startsAt: Date;
  durationMinutes: number;
  createdBy: Types.ObjectId | string;
  attendees: Array<Types.ObjectId | string>;
  /** Where to join: the Meetings page for LiveKit calls, otherwise a room whose random name keeps outsiders out. */
  joinUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

const meetingSchema = new Schema<MeetingDocument>(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String },
    startsAt: { type: Date, required: true, index: true },
    durationMinutes: { type: Number, required: true, min: 5, max: 480 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    attendees: [{ type: Schema.Types.ObjectId, ref: "User", index: true }],
    joinUrl: { type: String, required: true }
  },
  { timestamps: true }
);

export const MeetingModel = model<MeetingDocument>("Meeting", meetingSchema);
