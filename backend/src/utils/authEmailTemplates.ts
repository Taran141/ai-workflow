import { escapeHtml } from "./text";

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export const layout = (heading: string, intro: string, buttonLabel: string, link: string, footer: string) => `
  <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6; max-width: 520px;">
    <h2 style="margin-bottom: 8px;">${escapeHtml(heading)}</h2>
    <p>${escapeHtml(intro)}</p>
    <p>
      <a href="${escapeHtml(link)}" style="display: inline-block; padding: 10px 18px; background: #2563eb; color: #ffffff; border-radius: 6px; text-decoration: none;">
        ${escapeHtml(buttonLabel)}
      </a>
    </p>
    <p style="color: #4b5563; font-size: 13px;">${escapeHtml(footer)}</p>
    <p style="color: #6b7280; font-size: 12px; word-break: break-all;">${escapeHtml(link)}</p>
  </div>
`;

export const buildPasswordResetEmail = (name: string, link: string, validMinutes: number): EmailContent => {
  const intro = `Hi ${name}, we received a request to reset your AI Workflow password.`;
  const footer = `This link expires in ${validMinutes} minutes and can be used once. If you did not ask for a reset, you can ignore this email.`;
  return {
    subject: "Reset your AI Workflow password",
    text: `${intro}\n\nReset your password: ${link}\n\n${footer}`,
    html: layout("Reset your password", intro, "Choose a new password", link, footer)
  };
};

export const buildEmailVerificationEmail = (name: string, link: string, validHours: number): EmailContent => {
  const intro = `Hi ${name}, please confirm this is your email address so we can send you workflow notifications.`;
  const footer = `This link expires in ${validHours} hours. If you did not create an account, you can ignore this email.`;
  return {
    subject: "Confirm your email for AI Workflow",
    text: `${intro}\n\nConfirm your email: ${link}\n\n${footer}`,
    html: layout("Confirm your email", intro, "Confirm email", link, footer)
  };
};

export const buildLoginCodeEmail = (name: string, code: string, validMinutes: number): EmailContent => {
  const intro = `Hi ${name}, use this code to sign in to AI Workflow.`;
  const footer = `The code expires in ${validMinutes} minutes and can be used once. If you did not try to sign in, you can ignore this email; your password is unchanged.`;
  return {
    subject: `${code} is your AI Workflow sign-in code`,
    text: `${intro}\n\nYour code: ${code}\n\n${footer}`,
    html: `
  <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6; max-width: 520px;">
    <h2 style="margin-bottom: 8px;">Your sign-in code</h2>
    <p>${escapeHtml(intro)}</p>
    <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px;">${escapeHtml(code)}</p>
    <p style="color: #4b5563; font-size: 13px;">${escapeHtml(footer)}</p>
  </div>
`
  };
};
