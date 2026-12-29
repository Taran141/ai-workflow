# API Documentation

## REST API

The REST API is documented with OpenAPI, generated from the same validation schemas the server enforces:

- Swagger UI: `http://localhost:4200/api/docs/` (Docker) or `http://localhost:3000/api/docs/` (backend directly)
- Raw OpenAPI document: `/api/docs/openapi.json` (import into Postman, Insomnia, or a client generator)

Authenticate in Swagger UI with the token returned by `POST /auth/login` (the **Authorize** button).

Every response carries an `X-Request-Id` header. Unexpected (500) errors also include `requestId` in the body;
quote it when reporting a problem so it can be found in the server logs.

## Socket Events

Connect to the same origin with Socket.IO and pass the JWT as `auth: { token }`. Connections without a valid token
are rejected.

Client emits:

| Event | Payload | Notes |
| --- | --- | --- |
| `workflow:join` | `workflowId` | Subscribe to a workflow's task and comment events. Ignored if you cannot see the workflow. |
| `workflow:leave` | `workflowId` | Unsubscribe. |

Server emits:

| Event | Sent to | Payload |
| --- | --- | --- |
| `workflow-created` | the workflow's owner and participants, and admins | `{ workflowId, actorId }` |
| `workflow-updated` | the workflow's members, its room and admins, when its status changes | `{ workflowId, status }` |
| `workflow-deleted` | the workflow's former members, its room and admins | `{ workflowId }` |
| `meetings-updated` | the organizer, attendees and admins, when a meeting is scheduled or cancelled | `{ meetingId }` |
| `task-updated` | the workflow's room | `{ taskId, workflowId, ... }` (`deleted: true` when a task is removed) |
| `task-comment-added` | the workflow's room | the new comment |
| `activity-added` | the workflow's members and admins | the activity entry |
| `notification-created` | the recipient | `{ notification, unreadCount }` |
| `notification-read` | the recipient | `{ notification, unreadCount }` |
| `notification-unread-count` | the recipient (also on connect) | `{ unreadCount }` |
