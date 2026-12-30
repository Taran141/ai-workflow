import { OpenAPIRegistry, OpenApiGeneratorV3, ResponseConfig, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { z, ZodTypeAny } from "zod";
import { automationActions, automationTriggers } from "../constants/automation";
import { listActivitySchema } from "../validators/activity.validator";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  requestLoginCodeSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  verifyLoginCodeSchema
} from "../validators/auth.validator";
import { idParamsSchema, paginatedQuerySchema } from "../validators/common.validator";
import { createMeetingSchema } from "../validators/meeting.validator";
import { listNotificationSchema } from "../validators/notification.validator";
import { createTaskCommentSchema, createTaskSchema, listTaskSchema, updateTaskSchema } from "../validators/task.validator";
import { updateUserRoleSchema } from "../validators/user.validator";
import {
  createWorkflowSchema,
  generateWorkflowSchema,
  updateWorkflowSchema,
  workflowListSchema
} from "../validators/workflow.validator";

extendZodWithOpenApi(z);

/*
 * Request schemas are the real validators, so the docs always match what the API enforces.
 * Response schemas below are documentation only (the API returns Mongoose documents).
 */

const id = z.string().openapi({ example: "6650f1c2a1b2c3d4e5f60718" });
const timestamps = { createdAt: z.string().datetime(), updatedAt: z.string().datetime() };

const ErrorResponse = z
  .object({ message: z.string(), details: z.unknown().optional(), requestId: z.string().optional() })
  .openapi("Error");
const User = z
  .object({
    _id: id,
    name: z.string(),
    email: z.string().email(),
    phone: z.string().optional(),
    role: z.enum(["admin", "user"]),
    emailVerified: z.boolean(),
    ...timestamps
  })
  .openapi("User");
const AuthResponse = z.object({ user: User, token: z.string() }).openapi("AuthResponse");
const Workflow = z
  .object({
    _id: id,
    title: z.string(),
    description: z.string().optional(),
    prompt: z.string().optional(),
    status: z.enum(["draft", "active", "completed"]),
    createdBy: id,
    participants: z.array(id),
    stages: z.array(z.object({ name: z.string(), order: z.number() })),
    automationRules: z.array(z.object({ trigger: z.enum(automationTriggers), action: z.enum(automationActions) })),
    ...timestamps
  })
  .openapi("Workflow");
const Task = z
  .object({
    _id: id,
    title: z.string(),
    description: z.string().optional(),
    workflowId: id,
    createdBy: id.optional(),
    stageName: z.string(),
    assignedTo: id.nullable().optional(),
    status: z.enum(["todo", "in_progress", "done"]),
    priority: z.enum(["low", "medium", "high"]),
    deadline: z.string().datetime().nullable().optional(),
    ...timestamps
  })
  .openapi("Task");
const TaskComment = z
  .object({ _id: id, taskId: id, workflowId: id, authorId: id, authorName: z.string(), authorRole: z.string().optional(), message: z.string(), ...timestamps })
  .openapi("TaskComment");
const Notification = z
  .object({
    _id: id,
    title: z.string(),
    message: z.string(),
    type: z.string(),
    channel: z.enum(["IN_APP", "EMAIL", "SMS"]),
    status: z.enum(["PENDING", "SENT", "FAILED", "READ", "SKIPPED"]),
    isRead: z.boolean(),
    metadata: z.record(z.unknown()).optional(),
    ...timestamps
  })
  .openapi("Notification");
const Meeting = z
  .object({
    _id: id,
    title: z.string(),
    description: z.string().optional(),
    startsAt: z.string().datetime(),
    durationMinutes: z.number(),
    createdBy: id,
    attendees: z.array(id),
    joinUrl: z.string().url(),
    ...timestamps
  })
  .openapi("Meeting");
const Activity = z
  .object({ _id: id, actorId: id.optional(), action: z.string(), entityType: z.string(), entityId: z.string(), metadata: z.record(z.unknown()).optional(), ...timestamps })
  .openapi("Activity");
const page = <T extends ZodTypeAny>(item: T) =>
  z.object({ items: z.array(item), meta: z.object({ page: z.number(), limit: z.number(), total: z.number() }) });

const json = (schema: ZodTypeAny, description: string): ResponseConfig => ({
  description,
  content: { "application/json": { schema } }
});
const noContent: ResponseConfig = { description: "Done" };
const errors = {
  400: json(ErrorResponse, "Invalid input"),
  401: json(ErrorResponse, "Missing or invalid token"),
  403: json(ErrorResponse, "Not allowed"),
  404: json(ErrorResponse, "Not found, or not visible to you")
};

export const buildOpenApiDocument = () => {
  const registry = new OpenAPIRegistry();
  registry.registerComponent("securitySchemes", "bearerAuth", { type: "http", scheme: "bearer", bearerFormat: "JWT" });
  const secured = [{ bearerAuth: [] as string[] }];

  type Method = "get" | "post" | "patch" | "delete";
  const route = (
    method: Method,
    path: string,
    tag: string,
    summary: string,
    options: {
      body?: ZodTypeAny;
      query?: z.AnyZodObject;
      params?: z.AnyZodObject;
      responses: Record<number, ResponseConfig>;
      isPublic?: boolean;
    }
  ) =>
    registry.registerPath({
      method,
      path,
      tags: [tag],
      summary,
      security: options.isPublic ? undefined : secured,
      request: {
        ...(options.body ? { body: { content: { "application/json": { schema: options.body } } } } : {}),
        ...(options.query ? { query: options.query } : {}),
        ...(options.params ? { params: options.params } : {})
      },
      responses: options.responses
    });

  const idParams = idParamsSchema.shape.params;

  route("get", "/health/live", "Health", "Liveness check", { isPublic: true, responses: { 200: json(z.object({ status: z.string() }), "Process is up") } });
  route("get", "/health/ready", "Health", "Readiness check (database connected, not shutting down)", {
    isPublic: true,
    responses: { 200: json(z.object({ status: z.string() }), "Ready"), 503: json(z.object({ status: z.string() }), "Not ready") }
  });

  route("post", "/auth/register", "Auth", "Create an account (the first account becomes admin)", {
    isPublic: true,
    body: registerSchema.shape.body,
    responses: { 201: json(AuthResponse, "Registered"), 400: errors[400], 409: json(ErrorResponse, "Email already registered"), 429: json(ErrorResponse, "Too many attempts") }
  });
  route("post", "/auth/login", "Auth", "Log in", {
    isPublic: true,
    body: loginSchema.shape.body,
    responses: { 200: json(AuthResponse, "Logged in"), 401: json(ErrorResponse, "Invalid credentials"), 429: json(ErrorResponse, "Too many failed attempts") }
  });

  route("post", "/auth/login-code", "Auth", "Email a 6-digit sign-in code (same response whether or not the email exists)", {
    isPublic: true,
    body: requestLoginCodeSchema.shape.body,
    responses: { 200: json(z.object({ message: z.string() }), "Done"), 400: errors[400], 429: json(ErrorResponse, "Too many requests") }
  });
  route("post", "/auth/login-code/verify", "Auth", "Log in with the emailed code (5 tries per code)", {
    isPublic: true,
    body: verifyLoginCodeSchema.shape.body,
    responses: { 200: json(AuthResponse, "Logged in"), 401: json(ErrorResponse, "Invalid or expired code"), 429: json(ErrorResponse, "Too many failed attempts") }
  });

  const cookieNote = "Uses the httpOnly refresh_token cookie set by login/register (path /api/auth), not a bearer token.";
  const message = json(z.object({ message: z.string() }), "Done");
  route("post", "/auth/refresh", "Auth", `Get a new access token and rotate the refresh cookie. ${cookieNote}`, {
    isPublic: true,
    responses: { 200: json(AuthResponse, "New access token"), 401: json(ErrorResponse, "No session, expired, or revoked"), 403: json(ErrorResponse, "Cross-origin request") }
  });
  route("post", "/auth/logout", "Auth", `End this session and clear the refresh cookie. ${cookieNote}`, {
    isPublic: true,
    responses: { 204: noContent }
  });
  route("get", "/auth/me", "Auth", "The signed-in user", { responses: { 200: json(User, "Current user"), 401: errors[401] } });
  route("post", "/auth/forgot-password", "Auth", "Email a password reset link (same response whether or not the email exists)", {
    isPublic: true,
    body: forgotPasswordSchema.shape.body,
    responses: { 200: message, 429: json(ErrorResponse, "Too many requests") }
  });
  route("post", "/auth/reset-password", "Auth", "Set a new password using the emailed token; signs out all sessions", {
    isPublic: true,
    body: resetPasswordSchema.shape.body,
    responses: { 200: message, 400: json(ErrorResponse, "Invalid or expired token") }
  });
  route("post", "/auth/verify-email", "Auth", "Confirm an email address using the emailed token", {
    isPublic: true,
    body: verifyEmailSchema.shape.body,
    responses: { 200: json(User, "Verified"), 400: json(ErrorResponse, "Invalid or expired token") }
  });
  route("post", "/auth/resend-verification", "Auth", "Send the verification email again", {
    responses: { 200: message, 400: json(ErrorResponse, "Already verified"), 401: errors[401], 429: json(ErrorResponse, "Too many requests") }
  });

  route("get", "/workflows", "Workflows", "List workflows you can see", {
    query: workflowListSchema.shape.query,
    responses: { 200: json(page(z.object({ ...Workflow.shape, ownerName: z.string().optional() })), "Workflows"), 400: errors[400], 401: errors[401] }
  });
  route("post", "/workflows", "Workflows", "Create a workflow", {
    body: createWorkflowSchema.shape.body,
    responses: { 201: json(Workflow, "Created"), 400: errors[400], 401: errors[401] }
  });
  route("post", "/workflows/generate", "Workflows", "Generate a workflow and its tasks from a prompt", {
    body: generateWorkflowSchema.shape.body,
    responses: { 201: json(Workflow, "Generated"), 400: errors[400], 401: errors[401] }
  });
  route("get", "/workflows/{id}", "Workflows", "Get a workflow with its tasks", {
    params: idParams,
    responses: { 200: json(z.object({ workflow: Workflow, tasks: z.array(Task) }), "Workflow"), 400: errors[400], 401: errors[401], 404: errors[404] }
  });
  route("patch", "/workflows/{id}", "Workflows", "Update a workflow (owner or admin)", {
    params: idParams,
    body: updateWorkflowSchema.shape.body,
    responses: { 200: json(Workflow, "Updated"), ...errors }
  });
  route("delete", "/workflows/{id}", "Workflows", "Delete a workflow with its tasks, comments and notifications (owner or admin)", {
    params: idParams,
    responses: { 204: noContent, ...errors }
  });

  route("get", "/tasks", "Tasks", "List tasks you can see", {
    query: listTaskSchema.shape.query,
    responses: { 200: json(page(Task), "Tasks"), 400: errors[400], 401: errors[401], 404: errors[404] }
  });
  route("post", "/tasks", "Tasks", "Create a task (assigning someone makes them a participant)", {
    body: createTaskSchema.shape.body,
    responses: { 201: json(Task, "Created"), 400: errors[400], 401: errors[401], 404: errors[404] }
  });
  route("patch", "/tasks/{id}", "Tasks", "Update a task; send null to unassign or clear the deadline", {
    params: idParams,
    body: updateTaskSchema.shape.body,
    responses: { 200: json(Task, "Updated"), 400: errors[400], 401: errors[401], 404: errors[404] }
  });
  route("delete", "/tasks/{id}", "Tasks", "Delete a task (its creator, the workflow owner, or an admin)", {
    params: idParams,
    responses: { 204: noContent, ...errors }
  });
  route("get", "/tasks/{id}/comments", "Tasks", "List a task's comments", {
    params: idParams,
    responses: { 200: json(z.object({ items: z.array(TaskComment) }), "Comments"), 400: errors[400], 401: errors[401], 404: errors[404] }
  });
  route("post", "/tasks/{id}/comments", "Tasks", "Comment on a task", {
    params: idParams,
    body: createTaskCommentSchema.shape.body,
    responses: { 201: json(TaskComment, "Created"), 400: errors[400], 401: errors[401], 404: errors[404] }
  });

  route("get", "/meetings", "Meetings", "Meetings you organize or are invited to (admins: all) that may not have ended, soonest first", {
    query: paginatedQuerySchema.shape.query,
    responses: { 200: json(page(Meeting), "Meetings"), 400: errors[400], 401: errors[401] }
  });
  route("post", "/meetings", "Meetings", "Schedule a meeting with a video room; attendees get a notification", {
    body: createMeetingSchema.shape.body,
    responses: { 201: json(Meeting, "Created"), 400: errors[400], 401: errors[401] }
  });
  route("post", "/meetings/{id}/join", "Meetings", "Get a short-lived pass into the meeting's LiveKit call, from 10 minutes before it starts", {
    params: idParams,
    responses: {
      200: json(z.object({ url: z.string(), token: z.string() }), "Pass"),
      400: errors[400],
      401: errors[401],
      404: errors[404],
      409: { description: "The meeting is not open right now" },
      503: { description: "LiveKit is not set up" }
    }
  });
  route("delete", "/meetings/{id}", "Meetings", "Cancel a meeting (organizer or admin); attendees are notified", {
    params: idParams,
    responses: { 204: noContent, ...errors }
  });

  route("get", "/notifications", "Notifications", "List your notifications", {
    query: listNotificationSchema.shape.query,
    responses: { 200: json(page(Notification), "Notifications"), 400: errors[400], 401: errors[401] }
  });
  route("get", "/notifications/unread-count", "Notifications", "Your unread in-app notification count", {
    responses: { 200: json(z.object({ unreadCount: z.number() }), "Count"), 401: errors[401] }
  });
  route("patch", "/notifications/{id}/read", "Notifications", "Mark a notification as read", {
    params: idParams,
    responses: { 200: json(Notification, "Updated"), 400: errors[400], 401: errors[401], 404: errors[404] }
  });
  route("delete", "/notifications/{id}", "Notifications", "Delete a notification", {
    params: idParams,
    responses: { 204: noContent, 400: errors[400], 401: errors[401], 404: errors[404] }
  });

  route("get", "/activity-logs", "Activity", "Activity for workflows you can see", {
    query: listActivitySchema.shape.query,
    responses: { 200: json(page(Activity), "Activity"), 400: errors[400], 401: errors[401] }
  });

  route("get", "/users", "Users", "Workspace members (emails and phone numbers only for admins and yourself)", {
    responses: { 200: json(z.object({ items: z.array(z.object({ ...User.shape, email: User.shape.email.optional() })) }), "Users"), 401: errors[401] }
  });
  route("patch", "/users/{id}/role", "Users", "Change a user's role (admin only, not your own)", {
    params: updateUserRoleSchema.shape.params,
    body: updateUserRoleSchema.shape.body,
    responses: { 200: json(User, "Updated"), ...errors }
  });

  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: "3.0.3",
    info: {
      title: "AI Workflow Automation API",
      version: "1.0.0",
      description:
        "REST API for workflows, tasks, notifications and activity. Real-time updates are delivered over Socket.IO " +
        "(see docs/API.md). Authenticate with the token from /auth/login using the Authorize button."
    },
    servers: [{ url: "/api" }]
  });
};

/** Serves the OpenAPI document at /openapi.json and Swagger UI at the router root. */
export const apiDocsRouter = () => {
  const router = Router();
  const document = buildOpenApiDocument();
  router.get("/openapi.json", (_req, res) => res.json(document));
  router.use("/", swaggerUi.serve, swaggerUi.setup(document, { customSiteTitle: "AI Workflow API" }));
  return router;
};
