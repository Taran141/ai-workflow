# AI Workflow Automation & Real-Time Event System

Production-style SaaS monorepo for AI-generated workflow automation, real-time event streaming, and collaborative task orchestration.

## Monorepo Structure

```text
.
├── backend
├── frontend
├── docker-compose.yml
└── docs
```

## Highlights

- Clean backend architecture with controllers, services, repositories, middleware, events, and sockets
- Angular modular frontend with feature modules, shared components, route guards, and RxJS state
- AI-driven workflow generation using OpenAI-compatible APIs
- Real-time workflow, task, notification, and activity updates with Socket.IO
- JWT auth with role-based access
- MongoDB persistence with indexes and audit trails
- Docker-ready local development stack
- Test scaffolding for API, component, and socket validation

## Quick Start

### 1. Environment

Create the backend config from the template and fill in at least `JWT_SECRET`:

```bash
cp backend/.env.example backend/.env
```

AI, email and SMS settings are optional. Without them the app uses a built-in workflow template and skips email/SMS.
The frontend needs no configuration: it calls the API on its own origin (`/api`, `/socket.io`).

### 2. Run with Docker

```bash
docker compose up --build
```

Open `http://localhost:4200`. nginx in the frontend container serves the app and forwards `/api` and `/socket.io`
to the backend, so the browser only talks to one origin.

Services (only the app port is reachable from other machines; the rest are bound to localhost):

- App: `http://localhost:4200`
- Backend (direct, for debugging): `http://localhost:3000/api/health`
- MongoDB: `mongodb://localhost:27017` (compose uses its own `mongo` container, overriding `MONGODB_URI`)
- Redis: `redis://localhost:6379` (lets several backend servers share live updates and rate limits; see [Architecture](docs/ARCHITECTURE.md))

### 3. Run Locally Without Docker

You need a MongoDB to point `MONGODB_URI` at (local install or Atlas).

Backend:

```bash
cd backend
npm install
npm run dev
```

Frontend (the dev server proxies `/api` and `/socket.io` to `localhost:3000` via `proxy.conf.json`):

```bash
cd frontend
npm install
npm start
```

The first account you register becomes the workspace admin; admins can promote others from the People page.

## Demo Flow

1. Register a user.
2. Login and store JWT.
3. Create a workflow via AI prompt such as `Create employee onboarding workflow`.
4. Watch the dashboard update in real time as events and notifications are emitted.
5. Update tasks and view live activity feed changes across connected clients.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API Documentation](docs/API.md)

## Testing

Backend (tests start their own in-memory MongoDB, and never use the email/SMS/AI keys from your `.env`):

```bash
cd backend
npm run lint
npm run typecheck
npm test
```

Frontend (needs Chrome installed for the headless test runner):

```bash
cd frontend
npm run lint
npm test
```

GitHub Actions runs all of the above, plus a Docker image build, on every push to `master` and on every pull request
(see `.github/workflows/ci.yml`).

## Interview Framing

This project is designed to be resume-worthy for senior/product engineering interviews:

- AI-assisted workflow orchestration
- Event-driven backend architecture
- Realtime multi-client synchronization
- Production concerns: validation, rate limiting, logging, retries, Docker, RBAC

