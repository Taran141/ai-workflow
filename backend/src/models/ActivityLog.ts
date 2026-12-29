import { Schema, model } from "mongoose";

export interface ActivityLogDocument {
  _id: string;
  actorId?: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  dedupeKey?: string;
  /** Set when the workflow is deleted: the members who may still see its history. */
  audience?: string[];
  createdAt: Date;
  updatedAt: Date;
}

const activityLogSchema = new Schema<ActivityLogDocument>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, required: true, index: true },
    metadata: { type: Schema.Types.Mixed },
    dedupeKey: { type: String, unique: true, sparse: true, select: false },
    audience: { type: [String], default: undefined, select: false, index: true }
  },
  { timestamps: true }
);

activityLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
activityLogSchema.index({ "metadata.workflowId": 1, createdAt: -1 });

export const ActivityLogModel = model<ActivityLogDocument>("ActivityLog", activityLogSchema);

