import type { RenderedEmail } from "../email/render.js";

export interface OutgoingEmail extends RenderedEmail {
  to: string[];
}

/**
 * Delivery port. Generation never knows how emails are sent, so moving from
 * Resend to a newsletter platform (Buttondown, Beehiiv...) means adding one adapter.
 */
export interface Sender {
  send(email: OutgoingEmail): Promise<void>;
}
