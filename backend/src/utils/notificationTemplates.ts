import { NotificationDocument } from "../models/Notification";
import { EmailContent, layout } from "./authEmailTemplates";
import { escapeHtml } from "./text";

interface TemplateInput {
  title: string;
  message: string;
  type: NotificationDocument["type"];
  actorName?: string;
}

export const buildEmailTemplate = ({ title, message, type, actorName }: TemplateInput) => {
  const intro = actorName ? `${actorName} triggered a workflow update.` : "There is a new workflow update.";
  const subject = `[${type}] ${title}`;
  const text = `${title}\n\n${message}\n\n${intro}`;
  // Titles, messages and names contain user input, so escape them before putting them in HTML.
  const html = `
    <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6;">
      <h2 style="margin-bottom: 8px;">${escapeHtml(title)}</h2>
      <p style="margin-top: 0;">${escapeHtml(message)}</p>
      <p style="color: #4b5563;">${escapeHtml(intro)}</p>
    </div>
  `;

  return { subject, text, html };
};

interface MeetingEmailInput {
  title: string;
  actorName: string;
  startsAt: string;
  /** The Meetings page of the app. */
  meetingsUrl: string;
}

// UTC, because the server does not know each reader's time zone.
const formatUtc = (startsAt: string) =>
  `${new Date(startsAt).toLocaleString("en-US", { dateStyle: "full", timeStyle: "short", timeZone: "UTC" })} UTC`;

export const buildMeetingInviteEmail = ({
  title,
  actorName,
  startsAt,
  meetingsUrl,
  durationMinutes,
  joinUrl
}: MeetingEmailInput & { durationMinutes: number; joinUrl: string }): EmailContent => {
  const intro = `${actorName} invited you to "${title}" on ${formatUtc(startsAt)} (${durationMinutes} minutes).`;
  const footer = `To see the time in your own time zone, open Meetings: ${meetingsUrl}`;
  return {
    subject: `Meeting invitation: ${title}`,
    text: `${intro}\n\nJoin the meeting: ${joinUrl}\n\n${footer}`,
    html: layout(title, intro, "Join meeting", joinUrl, footer)
  };
};

export const buildMeetingCancelledEmail = ({ title, actorName, startsAt, meetingsUrl }: MeetingEmailInput): EmailContent => {
  const intro = `${actorName} cancelled "${title}", planned for ${formatUtc(startsAt)}.`;
  const footer = "You don't need to do anything.";
  return {
    subject: `Meeting cancelled: ${title}`,
    text: `${intro}\n\nYour meetings: ${meetingsUrl}\n\n${footer}`,
    html: layout(`Cancelled: ${title}`, intro, "Open Meetings", meetingsUrl, footer)
  };
};

export const buildSmsTemplate = ({ title, message }: Pick<TemplateInput, "title" | "message">) => `${title}: ${message}`;
