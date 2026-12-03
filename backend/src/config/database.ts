import mongoose from "mongoose";
import { env } from "./env";
import { logger } from "./logger";

export const connectDatabase = async () => {
  logger.info("Connecting to MongoDB...");
  await mongoose.connect(env.MONGODB_URI);
  logger.info("Connected to MongoDB");
};
