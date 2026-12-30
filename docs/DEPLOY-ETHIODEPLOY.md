# Deploying to EthioDeploy + Netlify (free tier)

The backend runs as a Docker container on EthioDeploy, the Angular app on Netlify, and the database on MongoDB Atlas.

| Part | Service | Plan |
|---|---|---|
| Backend (API + live socket) | EthioDeploy, built from `backend/Dockerfile` | Free: 256 MB RAM, ½ CPU |
| Frontend | Netlify, configured by [`netlify.toml`](../netlify.toml) | Free |
| Database | MongoDB Atlas | Free (M0) |

How the browser reaches the backend:

- **API (`/api/...`)** goes to the Netlify address, and Netlify forwards it to EthioDeploy. To the browser it is
  one site, which the login cookie (`SameSite=Strict`) and the backend's origin check both need.
- **Live updates (Socket.IO)** connect to EthioDeploy directly, because Netlify cannot forward websockets.
  The socket logs in with the access token, so no cookie is needed there.

Free-tier notes:

- EthioDeploy stops the backend after **30 minutes without HTTP requests**. An open live connection does not count,
  so live updates stop too. The next request waits up to 30 seconds while it starts; the socket reconnects by itself.
- No Redis: one container keeps rate limits and socket rooms in memory. Leave `REDIS_URL` unset.
- Files written to disk are wiped on every deploy. The app keeps nothing on disk; data lives in Atlas.

## 1. Database: MongoDB Atlas

Follow step 1 of [DEPLOY.md](DEPLOY.md#1-database-mongodb-atlas). Allow `0.0.0.0/0` under **Network Access**:
EthioDeploy publishes no fixed outgoing IP, so the long database password is what protects the database.

## 2. Backend on EthioDeploy

1. Sign in at [ethiodeploy.com](https://ethiodeploy.com) with GitHub and create a project from this repository.
   Note the project name: the backend's address is `https://<project>.ethiodeploy.app`.
2. **Root directory: `backend`.** The Dockerfile is used when it is in that folder.
   If EthioDeploy offers no root-directory setting, stop here: the build needs a Dockerfile at the repository root.
3. **Health check path: `/api/health`.** EthioDeploy checks `/` by default and the backend has no page there,
   so without this the deploy never goes live.
4. **Environment variables** (project settings; never commit them):

   | Name | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | the Atlas string from step 1 |
   | `JWT_SECRET` | a long random string, e.g. the output of `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `FRONTEND_URL` | your Netlify address, e.g. `https://your-site.netlify.app` (no trailing slash) |
   | `TRUST_PROXY` | `2` to start with; see step 5 |
   | `GEMINI_API_KEY` | optional, see [DEPLOY.md](DEPLOY.md#2-optional-keys) |
   | `EMAIL_USER`, `BREVO_API_KEY` | optional, for email: a sender address verified in [Brevo](https://www.brevo.com) (free plan) and a Brevo API key. Gmail's `EMAIL_PASS` does not work here: connections to Gmail's mail server time out |
   | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | optional, for video calls inside the app: from a [LiveKit](https://cloud.livekit.io) project's API keys page. Set them only here, never on Netlify |
   | `DAILY_API_KEY` | optional, used for calls when LiveKit is not set: an API key from [Daily](https://dashboard.daily.co) (10,000 free participant-minutes a month). Without either, meetings open public meet.jit.si rooms in a new tab |

   Do not set `PORT` (EthioDeploy sets it), `REDIS_URL` or `STATIC_DIR`.
5. Deploy. `https://<project>.ethiodeploy.app/api/health` should answer `{"status":"ok"}`, and
   `/api/health/ready` should show `"database":"up"`.

## 3. Frontend on Netlify

1. Replace `YOUR-PROJECT` with your EthioDeploy project name in **both** files and push:
   - [`netlify.toml`](../netlify.toml) (the `/api/*` forward)
   - [`frontend/src/app/core/config/app-config.netlify.ts`](../frontend/src/app/core/config/app-config.netlify.ts)
     (the socket address)
2. Sign in at [netlify.com](https://netlify.com) with GitHub → **Add new site → Import an existing project** → this
   repository. Netlify reads the build settings from `netlify.toml`; nothing to type in.
3. Copy the site's address and make sure `FRONTEND_URL` on EthioDeploy is exactly that address. If you rename the
   Netlify site or add a domain later, change `FRONTEND_URL` too, or logins are rejected by the origin check.

## 4. First visit

Open the Netlify address and **register your own account straight away**: the first account becomes the admin.
Check live updates: browser DevTools → **Network** → filter `socket.io` → the request should show status **101**.

## 5. Check the client IP (rate limiting)

API requests pass through Netlify and then EthioDeploy's own proxy, so `TRUST_PROXY` is probably `2`. Check it the
same way as [DEPLOY.md step 5](DEPLOY.md#5-check-the-client-ip-rate-limiting), using
`https://your-site.netlify.app/api/docs` and EthioDeploy's logs: the logged `"ip"` must be your address, and must not
be `1.2.3.4` when you send `X-Forwarded-For: 1.2.3.4`.

## Updating the app

Push to `master`. EthioDeploy rebuilds the backend and Netlify rebuilds the frontend. Changes to environment
variables on EthioDeploy take effect on the next deploy.
