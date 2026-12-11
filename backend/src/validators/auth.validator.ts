import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().email();
const newPasswordSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/[A-Z]/, "Must include uppercase letter")
  .regex(/[a-z]/, "Must include lowercase letter")
  .regex(/[0-9]/, "Must include a number");
const emailedTokenSchema = z.string().trim().min(20).max(200);

// Role is deliberately not accepted here: the server decides it (see AuthService.register).
export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: emailSchema,
    // Stored in E.164 (+919876543210), the format SMS providers require.
    phone: z
      .string()
      .transform((value) => value.replace(/[\s\-()]/g, ""))
      .pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/, "Enter the phone number with its country code, e.g. +91 9876543210"))
      .optional(),
    password: newPasswordSchema
  })
});

export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(8).max(128)
  })
});

export const forgotPasswordSchema = z.object({
  body: z.object({
    email: emailSchema
  })
});

export const resetPasswordSchema = z.object({
  body: z.object({
    token: emailedTokenSchema,
    password: newPasswordSchema
  })
});

export const verifyEmailSchema = z.object({
  body: z.object({
    token: emailedTokenSchema
  })
});

export const requestLoginCodeSchema = z.object({
  body: z.object({
    email: emailSchema
  })
});

export const verifyLoginCodeSchema = z.object({
  body: z.object({
    email: emailSchema,
    code: z.string().trim().regex(/^[0-9]{6}$/, "Enter the 6-digit code")
  })
});
