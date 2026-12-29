import { z } from "zod";

export const listActivitySchema = z.object({
  query: z.object({
    entityType: z.enum(["workflow", "task", "user"]).optional(),
    entityId: z.string().max(64).optional(),
    search: z.string().max(100).optional(),
    page: z.string().optional(),
    limit: z.string().optional()
  })
});
