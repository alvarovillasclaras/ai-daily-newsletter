import { Resend } from "resend";
import type { Sender } from "./sender.js";

/** Sends one email per recipient (batch API) so recipients never see each other's address. */
export function createResendSender({ apiKey, from }: { apiKey: string; from: string }): Sender {
  const resend = new Resend(apiKey);
  return {
    async send({ to, subject, html, text }) {
      const { error } = await resend.batch.send(to.map((recipient) => ({ from, to: [recipient], subject, html, text })));
      if (error) {
        throw new Error(`Resend failed: ${error.message}`);
      }
    },
  };
}
