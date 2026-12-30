// Runs before each test file imports any app code. dotenv never overrides variables that are already set,
// so these values win over a developer's backend/.env, and the empty strings ("not set") make sure tests
// can never send real email/SMS or call paid AI APIs.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-not-for-production";
process.env.MONGODB_URI = process.env.TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017";
process.env.TRUST_PROXY = "0";
process.env.JWT_EXPIRES_IN = "15m";
process.env.FRONTEND_URL = "http://localhost:4200";
process.env.COOKIE_SECURE = "false";

for (const key of [
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "EMAIL_USER",
  "EMAIL_PASS",
  "BREVO_API_KEY",
  "LIVEKIT_URL",
  "LIVEKIT_API_KEY",
  "LIVEKIT_API_SECRET",
  "DAILY_API_KEY",
  "TWILIO_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_PHONE",
  "REDIS_URL"
]) {
  process.env[key] = "";
}
