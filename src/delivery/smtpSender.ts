import nodemailer from "nodemailer";
import type { Sender } from "./sender.js";

/** The only part of a Nodemailer transport we use; lets tests run without a mail server. */
export interface MailTransport {
  sendMail(options: { from: string; to: string; subject: string; html: string; text: string }): Promise<unknown>;
}

/** Sends one message per recipient over SMTP, so recipients never see each other's address. */
export function createSmtpSender({ transport, from }: { transport: MailTransport; from: string }): Sender {
  return {
    async send({ to, subject, html, text }) {
      for (const recipient of to) {
        try {
          await transport.sendMail({ from, to: recipient, subject, html, text });
        } catch (error) {
          throw new Error(`Sending to ${recipient} failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    },
  };
}

/**
 * Gmail over SMTP with an app password (Google Account → Security → 2-Step Verification → App passwords).
 * Gmail allows roughly 500 messages a day from a personal account.
 */
export function createGmailSender(
  { user, password, from, timeoutMs }: { user: string; password: string; from: string; timeoutMs?: number },
): Sender {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass: password },
    ...(timeoutMs === undefined ? {} : { connectionTimeout: timeoutMs, greetingTimeout: timeoutMs, socketTimeout: timeoutMs }),
  });
  return createSmtpSender({ transport, from });
}
