import rateLimit from "express-rate-limit";

const tooManyAttempts = { message: "Too many attempts. Please wait a few minutes and try again." };

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false
});

/**
 * Slows down password guessing: 10 failed logins per 15 minutes for one account from one IP.
 * Successful logins don't count, and other accounts / other IPs are unaffected.
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.email ?? "").trim().toLowerCase()}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooManyAttempts
});

/**
 * Limits actions that send email (password reset, resend verification) to 5 per hour for one address or user
 * from one IP, so they cannot be used to flood someone's inbox.
 */
export const emailActionRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `${req.ip}:${req.user?.userId ?? String(req.body?.email ?? "").trim().toLowerCase()}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooManyAttempts
});

/** Limits account creation to 20 per hour per IP. */
export const registerRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooManyAttempts
});
