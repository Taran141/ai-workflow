# Deploying to Render (free tier)

The whole app runs as **one Render web service**: the backend serves the API, the live socket connection and the
built Angular app from the same URL. Redis runs on Render (Key Value) and the database on MongoDB Atlas.
Everything is set up by [`render.yaml`](../render.yaml); you only create the accounts and paste in the secrets.

| Part | Service | Plan |
|---|---|---|
| App (API + frontend) | Render web service | Free |
| Redis | Render Key Value | Free |
| Database | MongoDB Atlas | Free (M0) |

Free-tier note: Render puts the app to sleep after about 15 minutes without visitors. The next visit takes about a
minute while it wakes up. Data is safe: it lives in Atlas.

## 1. Database: MongoDB Atlas

1. Sign up at [mongodb.com/atlas](https://www.mongodb.com/atlas) and create a **free (M0)** cluster.
   Pick a region close to Render's Singapore region, for example AWS Singapore or AWS Mumbai.
2. **Database Access:** add a database user with a long generated password.
3. **Network Access:** add `0.0.0.0/0` (allow from anywhere). Render's free tier has no fixed outgoing IP
   address, so Atlas cannot be limited to Render; the strong password is what protects the database.
4. **Connect → Drivers:** copy the connection string and add the database name `ai-workflow` before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/ai-workflow?retryWrites=true&w=majority`

## 2. Optional keys

- **AI:** a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) (has a free tier).
  Without it, workflows come from the built-in template.
- **Email:** a Gmail address and a Gmail [app password](https://support.google.com/accounts/answer/185833),
  ideally from a separate Gmail account made for the demo. Without it, email is skipped.
- **Video calls:** the URL, API key and secret of a [LiveKit](https://cloud.livekit.io) project run calls inside the app.
  Or an API key from [Daily](https://dashboard.daily.co) (10,000 free participant-minutes a month)
  opens calls inside the app. Without either, meetings open public meet.jit.si rooms in a new tab.
- Leave SMS (Twilio) off: every message costs money.

## 3. Create the services on Render

1. Sign up at [render.com](https://render.com) with your GitHub account.
2. **New → Blueprint**, pick the `ai-workflow` repository, branch `master`.
3. Render reads `render.yaml` and asks for the secret values:
   - `MONGODB_URI`: the Atlas string from step 1 (required)
   - `GEMINI_API_KEY`, `EMAIL_USER`, `EMAIL_PASS`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `DAILY_API_KEY`: optional, leave blank to skip
4. Click **Apply**. Render creates the web service `ai-workflow` and the Redis `ai-workflow-redis`,
   generates `JWT_SECRET`, and starts the first build (about 5 to 10 minutes).

## 4. First visit

1. Open the URL Render shows, for example `https://ai-workflow.onrender.com`.
2. **Register your own account straight away.** The first account becomes the admin.
3. For recruiters, register a second account (for example `demo@yourname.dev`) and put its email and password in
   the README. Anyone with the demo login can change the demo's data, so keep nothing private in it.

## 5. Check the client IP (rate limiting)

Rate limits count requests per visitor IP, so the app must know how many proxies Render puts in front of it
(`TRUST_PROXY`, set to `3` in `render.yaml`). Check it once:

1. Search "what is my IP" and note your address.
2. Open `https://YOUR-APP.onrender.com/api/docs` in the browser.
3. In Render, open the service → **Logs** and find that request. Its `"ip"` should be **your** address.
   - If it shows some other address (Render's or Cloudflare's): raise `TRUST_PROXY` by 1.
4. In PowerShell, send a request with a fake address:
   `curl.exe -H "X-Forwarded-For: 1.2.3.4" https://YOUR-APP.onrender.com/api/docs`
   The logged `"ip"` must **not** be `1.2.3.4`. If it is, lower `TRUST_PROXY` by 1.

Change it under the service's **Environment** tab; saving restarts the app.

## Updating the app

Push to `master`. Render rebuilds and swaps in the new version automatically (about 3 to 5 minutes); GitHub Actions
runs the tests at the same time.

- **Settings and keys:** change them in the service's **Environment** tab; saving restarts the app.
- **Something broke:** service → **Events** → pick the last good deploy → **Rollback**.
- **Data:** users and workflows live in Atlas and survive every deploy and rollback.

## Using your own domain

1. Buy a domain (Cloudflare Registrar, Porkbun or Namecheap) and decide on an address, for example
   `workflow.yourname.dev`.
2. Render: service → **Settings → Custom Domains → Add**, then add the DNS record Render shows (usually a CNAME) at
   your registrar. Render turns on HTTPS once the record is found.
3. **Set `FRONTEND_URL`** to the new address, for example `https://workflow.yourname.dev`, under **Environment**.
   It defaults to the `onrender.com` URL; until you change it, logins from the new domain are rejected by the origin
   check, and email links point to the old address.
