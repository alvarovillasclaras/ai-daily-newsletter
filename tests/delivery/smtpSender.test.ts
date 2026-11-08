import { describe, expect, it } from "vitest";
import { createSmtpSender, type MailTransport } from "../../src/delivery/smtpSender.js";

const email = { subject: "IA Diaria", html: "<p>hola</p>", text: "hola", to: ["a@x.com", "b@x.com"] };

function fakeTransport(failFor?: string): MailTransport & { sent: Record<string, unknown>[] } {
  const sent: Record<string, unknown>[] = [];
  return {
    sent,
    async sendMail(options) {
      if (options.to === failFor) throw new Error("550 rejected");
      sent.push(options);
      return {};
    },
  };
}

describe("createSmtpSender", () => {
  it("sends one message per recipient so recipients never see each other", async () => {
    const transport = fakeTransport();
    await createSmtpSender({ transport, from: "IA Diaria <me@gmail.com>" }).send(email);

    expect(transport.sent).toEqual([
      { from: "IA Diaria <me@gmail.com>", to: "a@x.com", subject: "IA Diaria", html: "<p>hola</p>", text: "hola" },
      { from: "IA Diaria <me@gmail.com>", to: "b@x.com", subject: "IA Diaria", html: "<p>hola</p>", text: "hola" },
    ]);
  });

  it("reports which recipient failed", async () => {
    const transport = fakeTransport("b@x.com");
    await expect(createSmtpSender({ transport, from: "me@gmail.com" }).send(email)).rejects.toThrow(/b@x\.com.*550 rejected/);
  });
});
