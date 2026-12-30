import { Router } from "express";
import { MeetingController } from "../controllers/meeting.controller";
import { authenticate } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/asyncHandler.middleware";
import { validate } from "../middleware/validation.middleware";
import { idParamsSchema, paginatedQuerySchema } from "../validators/common.validator";
import { createMeetingSchema } from "../validators/meeting.validator";

const router = Router();
const controller = new MeetingController();

router.use(authenticate);
router.get("/", validate(paginatedQuerySchema), asyncHandler((req, res) => controller.list(req, res)));
router.post("/", validate(createMeetingSchema), asyncHandler((req, res) => controller.create(req, res)));
router.post("/:id/join", validate(idParamsSchema), asyncHandler((req, res) => controller.join(req, res)));
router.delete("/:id", validate(idParamsSchema), asyncHandler((req, res) => controller.cancel(req, res)));

export default router;
