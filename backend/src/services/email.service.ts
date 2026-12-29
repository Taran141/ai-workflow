import nodemailer from "nodemailer";
import { env } from "../config/env";
import { logger } from "../config/logger";

// People wait for some of these emails (e.g. at sign-up), so an unreachable mail server must fail quickly.
const EMAIL_TIMEOUT_MS = 10_000;

interface EmailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export class EmailService {
  private transporter = env.EMAIL_USER && env.EMAIL_PASS
    ? nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: env.EMAIL_USER,
          pass: env.EMAIL_PASS
        },
        connectionTimeout: EMAIL_TIMEOUT_MS
      })
    : null;

  isEnabled() {
    return Boolean(env.EMAIL_USER && (env.BREVO_API_KEY || this.transporter));
  }

  async send(payload: EmailPayload) {
    if (env.BREVO_API_KEY && env.EMAIL_USER) {
      return { skipped: false as const, messageId: await this.sendWithBrevo(payload, env.BREVO_API_KEY, env.EMAIL_USER) };
    }

    if (!this.transporter || !env.EMAIL_USER) {
      logger.warn("Email service is not configured. Skipping email notification.");
      return { skipped: true as const };
    }

    const result = await this.transporter.sendMail({
      from: env.EMAIL_USER,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html
    });

    return {
      skipped: false as const,
      messageId: result.messageId
    };
  }

  /** Over HTTPS, for hosts that block the SMTP ports Gmail needs. */
  private async sendWithBrevo(payload: EmailPayload, apiKey: string, from: string) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: "AI Workflow", email: from },
        to: [{ email: payload.to }],
        subject: payload.subject,
        textContent: payload.text,
        htmlContent: payload.html
      }),
      signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS)
    });
    if (!response.ok) {
      throw new Error(`Brevo rejected the email (${response.status}): ${await response.text()}`);
    }
    return ((await response.json()) as { messageId?: string }).messageId;
  }
}
