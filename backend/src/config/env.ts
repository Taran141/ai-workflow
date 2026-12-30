import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(12),
  // Access tokens are short-lived; sessions are kept alive by the refresh-token cookie.
  JWT_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  // Send the refresh cookie only over HTTPS. Defaults to on in production (browsers also allow it on http://localhost).
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  // The app's public URL (CORS, origin check, links in emails). On Render it defaults to the service's own URL.
  FRONTEND_URL: z.string().default(process.env.RENDER_EXTERNAL_URL || "http://localhost:4200"),
  // Folder with the built Angular app. When set, the API also serves the app, so the whole site is one origin.
  STATIC_DIR: z.string().optional(),
  // Number of reverse proxies (e.g. nginx) in front of the API, so req.ip and rate limiting see the real client.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  // Error tracking is enabled only when a Sentry DSN is configured.
  SENTRY_DSN: z.string().url().optional(),
  REDIS_URL: z.string().optional(),
  EMAIL_USER: z.string().email().optional(),
  EMAIL_PASS: z.string().optional(),
  // Sends email over HTTPS instead of Gmail SMTP, from EMAIL_USER.
  BREVO_API_KEY: z.string().optional(),
  // Calls run on LiveKit inside the app when all three are set.
  LIVEKIT_URL: z.string().regex(/^wss?:\/\//, "must start with wss://").optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),
  // Without LiveKit, meetings use Daily video rooms when set, and public meet.jit.si rooms otherwise.
  DAILY_API_KEY: z.string().optional(),
  TWILIO_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE: z.string().optional()
});

// `KEY=` in a .env file or env_file yields "", which should mean "not set" rather than an invalid value.
const definedEnv = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ""));

export const env = envSchema.parse(definedEnv);

export const cookieSecure = env.COOKIE_SECURE ? env.COOKIE_SECURE === "true" : env.NODE_ENV === "production";
