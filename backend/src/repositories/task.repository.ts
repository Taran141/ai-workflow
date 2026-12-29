import { FilterQuery, UpdateQuery } from "mongoose";
import { TaskDocument, TaskModel } from "../models/Task";

export class TaskRepository {
  create(data: Partial<TaskDocument>) {
    return TaskModel.create(data);
  }

  createMany(data: Array<Partial<TaskDocument>>) {
    return TaskModel.insertMany(data);
  }

  findById(id: string) {
    return TaskModel.findById(id);
  }

  findManyByIds(ids: string[]) {
    return TaskModel.find({ _id: { $in: ids } });
  }

  findByWorkflowId(workflowId: string) {
    return TaskModel.find({ workflowId }).sort({ createdAt: 1 });
  }

  findMany(filter: FilterQuery<TaskDocument>, skip: number, limit: number) {
    return TaskModel.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 });
  }

  count(filter: FilterQuery<TaskDocument>) {
    return TaskModel.countDocuments(filter);
  }

  /** Returns the task as it was right before this change, so of several identical requests only one sees a difference. */
  updateReturningPrevious(id: string, data: UpdateQuery<TaskDocument>) {
    return TaskModel.findByIdAndUpdate(id, data, { runValidators: true });
  }

  unassign(workflowId: string, userIds: string[]) {
    return TaskModel.updateMany({ workflowId, assignedTo: { $in: userIds } }, { $unset: { assignedTo: 1 } });
  }

  /** Stages outside `stageNames` that tasks are still on. */
  findOtherStages(workflowId: string, stageNames: string[]) {
    return TaskModel.distinct("stageName", { workflowId, stageName: { $nin: stageNames } });
  }

  delete(id: string) {
    return TaskModel.findByIdAndDelete(id);
  }

  deleteByWorkflowId(workflowId: string) {
    return TaskModel.deleteMany({ workflowId });
  }
}
