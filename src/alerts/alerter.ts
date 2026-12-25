import type { Sender } from "../delivery/sender.js";

export interface Alert {
  subject: string;
  body: string;
}

/** Sends an alert to the owner. Resolves to whether it was delivered; never throws. */
export type Alerter = (alert: Alert) => Promise<boolean>;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function createAlerter({ sender, to, log }: { sender: Sender; to: string; log: (message: string) => void }): Alerter {
  return async ({ subject, body }) => {
    try {
      await sender.send({
        to: [to],
        subject,
        text: body,
        html: `<div style="font-family:sans-serif;font-size:15px;line-height:24px;white-space:pre-wrap">${escapeHtml(body)}</div>`,
      });
      log("Alert sent to the owner");
      return true;
    } catch (error) {
      log(`Could not send the alert: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  };
}
