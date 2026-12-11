import { Router } from "express";
import { AuthController } from "../controllers/auth.controller";
import { asyncHandler } from "../middleware/asyncHandler.middleware";
import { authenticate } from "../middleware/auth.middleware";
import { emailActionRateLimiter, loginIpRateLimiter, loginRateLimiter, registerRateLimiter } from "../middleware/rateLimiter.middleware";
import { requireSameOrigin } from "../middleware/sameOrigin.middleware";
import { validate } from "../middleware/validation.middleware";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  requestLoginCodeSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  verifyLoginCodeSchema
} from "../validators/auth.validator";

const router = Router();
const controller = new AuthController();

router.post("/register", registerRateLimiter, validate(registerSchema), asyncHandler((req, res) => controller.register(req, res)));
router.post("/login", loginIpRateLimiter, loginRateLimiter, validate(loginSchema), asyncHandler((req, res) => controller.login(req, res)));

// Passwordless sign-in with a code sent by email.
router.post(
  "/login-code",
  emailActionRateLimiter,
  validate(requestLoginCodeSchema),
  asyncHandler((req, res) => controller.requestLoginCode(req, res))
);
router.post(
  "/login-code/verify",
  loginIpRateLimiter,
  loginRateLimiter,
  validate(verifyLoginCodeSchema),
  asyncHandler((req, res) => controller.loginWithCode(req, res))
);

// Authenticated by the refresh cookie rather than a bearer token.
router.post("/refresh", requireSameOrigin, asyncHandler((req, res) => controller.refresh(req, res)));
router.post("/logout", requireSameOrigin, asyncHandler((req, res) => controller.logout(req, res)));

router.post(
  "/forgot-password",
  emailActionRateLimiter,
  validate(forgotPasswordSchema),
  asyncHandler((req, res) => controller.forgotPassword(req, res))
);
router.post("/reset-password", validate(resetPasswordSchema), asyncHandler((req, res) => controller.resetPassword(req, res)));
router.post("/verify-email", validate(verifyEmailSchema), asyncHandler((req, res) => controller.verifyEmail(req, res)));

router.get("/me", authenticate, asyncHandler((req, res) => controller.me(req, res)));
router.post(
  "/resend-verification",
  authenticate,
  emailActionRateLimiter,
  asyncHandler((req, res) => controller.resendVerification(req, res))
);

export default router;
