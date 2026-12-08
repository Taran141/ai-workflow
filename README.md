# AI Workflow Automation

[![CI](https://github.com/Taran141/ai-workflow/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Taran141/ai-workflow/actions/workflows/ci.yml)

A full-stack app for running team processes such as onboarding, product launches or approvals.
Describe a process in one sentence, AI drafts it as stages and tasks, and everyone on the workflow sees changes live,
gets notified, and can trace who did what.

<!-- Live demo link and a short GIF go here once the app is deployed. -->

**Stack:** Angular · Node.js / Express · TypeScript · MongoDB · Socket.IO · Redis · OpenAI / Gemini · Docker · GitHub Actions

## What it does

- **AI workflow drafts:** type "Create employee onboarding workflow" and get stages, tasks, priorities and deadlines.
  Works with OpenAI or Gemini; without an API key a built-in template is used.
- **Automation rules that run:** for example "when every task in a stage is done, notify the owner" or "when every task
  in the workflow is done, mark it completed".
- **Live collaboration:** task changes, comments, notifications and the activity feed update instantly in every open browser.
- **Notifications:** in-app, plus email (Nodemailer) and SMS (Twilio) when configured, each with per-user preferences.
- **Accounts and roles:** sign-up with email verification, password reset, admins and regular users. Workflow owners
  manage their workflows; participants see them and work on their tasks.
- **Audit trail:** every change is recorded with who did it and when.

## How it works

```mermaid
flowchart LR
  Browser["Angular app"] -->|"REST /api"| API["Express API"]
  Browser <-->|"WebSocket"| WS["Socket.IO"]
  API --> Services["Services and access rules"]
  Services --> Mongo[("MongoDB")]
  Services -->|"emit"| Bus["Event bus<br/>(saved event log, retries)"]
  Bus --> Handlers["Handlers: activity log, notifications,<br/>automation rules, email / SMS"]
  Handlers --> WS
  WS <--> Redis[("Redis")]
  Services -->|"prompt"| AI["OpenAI / Gemini"]
```

Every change (task completed, workflow created, ...) is saved as an event before its side effects run. Handlers write the
activity log, send notifications, run automation rules and push live updates. A failed handler is retried, and events
left unfinished by a crash are replayed on the next start.

## Engineering highlights

- **AI output is treated as untrusted input.** The model's JSON is validated and normalised with Zod: priorities are
  coerced, deadlines clamped, unknown automation rules dropped. If the reply is unusable, or the call fails or times
  out, the app falls back to a template instead of failing the request.
- **Reliable side effects.** Events are stored in MongoDB, handlers retry with back-off, and every notification is
  keyed by its event id, so a retry never notifies anyone twice.
- **Runs on several servers.** With `REDIS_URL` set, Socket.IO broadcasts and rate-limit counters are shared through
  Redis, so updates reach every browser and login limits hold across all servers.
- **Secure sessions.** Short-lived access tokens, refresh tokens in an httpOnly cookie that rotate on every use (a
  reused token revokes the session), login rate limiting, and a same-origin check.
- **Access control in one place.** Owners, participants and admins are checked in a single service. Resources you may
  not see return 404, so their existence is not revealed.
- **Operations.** Structured logging (pino), health and readiness endpoints, graceful shutdown, optional Sentry error
  tracking, and OpenAPI docs at `/api/docs`.

## Run it

Create the backend config and set at least `JWT_SECRET`:

```bash
cp backend/.env.example backend/.env
```

AI, email and SMS settings are optional. Without them the app uses the built-in workflow template and skips email/SMS.

**With Docker** (MongoDB, Redis, backend and frontend):

```bash
docker compose up --build
```

Open `http://localhost:4200`. nginx serves the app and forwards `/api` and `/socket.io` to the backend, so the browser
talks to a single origin. API docs are at `http://localhost:4200/api/docs`.

**Without Docker** (needs a MongoDB for `MONGODB_URI`; Redis is optional for a single server). Run each in its own
terminal from the repo root:

```bash
cd backend && npm install && npm run dev
cd frontend && npm install && npm start
```

The first account you register becomes the admin; admins can promote others from the People page.

**Try it:** register, generate a workflow from a prompt, then open the same workflow in a second browser as another user
and complete tasks. Both windows update live, and the automation rules fire as stages finish.

## Tests

```bash
cd backend && npm run lint && npm run typecheck && npm test
cd frontend && npm run lint && npm test
```

- **Backend:** 79 integration tests against an in-memory MongoDB, covering auth, permissions, workflows, events,
  sockets, AI parsing and automation. They never use the real email, SMS or AI keys from `.env`. A two-server test runs
  against a real Redis when `TEST_REDIS_URL` is set.
- **Frontend:** unit tests for guards, interceptors and the session service (needs Chrome).
- **CI:** GitHub Actions runs lint, type checks, both test suites (with a Redis service) and the Docker image builds on
  every push and pull request.

## Known limits

- Automation rules come from a fixed set of triggers and actions; there is no rule editor in the UI yet.
- If two servers start at the same moment, both may replay the same leftover event. Notifications are not repeated,
  but a live update may be sent twice.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [REST and socket API](docs/API.md)
- [Deploying to Render](docs/DEPLOY.md)
- [Deploying to EthioDeploy + Netlify](docs/DEPLOY-ETHIODEPLOY.md)
