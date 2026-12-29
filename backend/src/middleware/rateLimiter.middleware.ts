import rateLimit from "express-rate-limit";
import { RedisReply, RedisStore } from "rate-limit-redis";
import { redis } from "../config/redis";
import { TokenService } from "../services/token.service";

const tokenService = new TokenService();

// With Redis every server shares the counters; otherwise each server would allow the full limit on its own.
const sharedStore = (name: string) => {
  const client = redis;
  return client
    ? new RedisStore({
        prefix: `rate-limit:${name}:`,
        sendCommand: (command: string, ...args: string[]) => client.call(command, ...args) as Promise<RedisReply>
      })
    : undefined;
};

const tooManyAttempts = { message: "Too many attempts. Please wait a few minutes and try again." };

/** 300 requests per 15 minutes per signed-in user (an office shares one IP), or per IP for everyone else. */
export const apiRateLimiter = rateLimit({
  store: sharedStore("api"),
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req) => {
    try {
      // Runs before `authenticate`. The signature is checked, so made-up tokens don't earn a fresh counter.
      return `user:${tokenService.verify(req.headers.authorization?.replace("Bearer ", "") ?? "").userId}`;
    } catch {
      return req.ip ?? "unknown";
    }
  },
  message: { message: "Too many requests. Please wait a few minutes and try again." },
  standardHeaders: true,
  legacyHeaders: false
});

/**
 * Slows down password guessing: 10 failed logins per 15 minutes for one account from one IP.
 * Successful logins don't count, and other accounts / other IPs are unaffected.
 */
export const loginRateLimiter = rateLimit({
  store: sharedStore("login"),
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.email ?? "").trim().toLowerCase()}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooManyAttempts
});

/**
 * Stops one IP from guessing passwords across many accounts (the limiter above counts per account):
 * 50 failed logins per 15 minutes per IP.
 */
export const loginIpRateLimiter = rateLimit({
  store: sharedStore("loginIp"),
  windowMs: 15 * 60 * 1000,
  max: 50,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooManyAttempts
});

/**
 * Limits actions that send email (password reset, resend verification, sign-in codes) to 5 per hour for one address or user
 * from one IP, so they cannot be used to flood someone's inbox.
 */
export const emailActionRateLimiter = rateLimit({
  store: sharedStore("emailAction"),
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `${req.ip}:${req.user?.userId ?? String(req.body?.email ?? "").trim().toLowerCase()}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooManyAttempts
});

/** Limits account creation to 20 per hour per IP. */
export const registerRateLimiter = rateLimit({
  store: sharedStore("register"),
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooManyAttempts
});
