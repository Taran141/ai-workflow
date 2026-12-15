import { FilterQuery } from "mongoose";
import { MeetingDocument, MeetingModel } from "../models/Meeting";

export class MeetingRepository {
  create(data: Partial<MeetingDocument>) {
    return MeetingModel.create(data);
  }

  findById(id: string) {
    return MeetingModel.findById(id);
  }

  findMany(filter: FilterQuery<MeetingDocument>, skip: number, limit: number) {
    return MeetingModel.find(filter).skip(skip).limit(limit).sort({ startsAt: 1 });
  }

  count(filter: FilterQuery<MeetingDocument>) {
    return MeetingModel.countDocuments(filter);
  }

  delete(id: string) {
    return MeetingModel.findByIdAndDelete(id);
  }
}
