import { describe, expect, it } from "vitest";
import { resolveSenderConfig } from "../../src/delivery/senderFromEnv.js";

describe("resolveSenderConfig", () => {
  it("uses Gmail when a Gmail app password is configured, with the Gmail address as sender by default", () => {
    expect(resolveSenderConfig({ GMAIL_USER: "me@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh", RESEND_API_KEY: "re_x" })).toEqual({
      provider: "gmail",
      user: "me@gmail.com",
      password: "abcd efgh",
      from: "IA Diaria <me@gmail.com>",
    });
  });

  it("with Gmail, always sends from the Gmail address and keeps only the display name of NEWSLETTER_FROM", () => {
    const config = resolveSenderConfig({
      GMAIL_USER: "me@gmail.com",
      GMAIL_APP_PASSWORD: "x",
      NEWSLETTER_FROM: '"IA Diaria <onboarding@resend.dev>"',
    });
    expect(config.from).toBe("IA Diaria <me@gmail.com>");
  });

  it("falls back to Resend", () => {
    expect(resolveSenderConfig({ RESEND_API_KEY: "re_x", NEWSLETTER_FROM: "IA <a@b.com>" })).toEqual({
      provider: "resend",
      apiKey: "re_x",
      from: "IA <a@b.com>",
    });
  });

  it("explains what is missing when no provider is configured", () => {
    expect(() => resolveSenderConfig({})).toThrow(/GMAIL_USER.*GMAIL_APP_PASSWORD.*RESEND_API_KEY/);
  });

  it("requires the Gmail user next to the app password", () => {
    expect(() => resolveSenderConfig({ GMAIL_APP_PASSWORD: "x" })).toThrow(/GMAIL_USER/);
  });
});
