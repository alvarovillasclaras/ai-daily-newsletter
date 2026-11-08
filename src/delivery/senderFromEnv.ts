import { createResendSender } from "./resendSender.js";
import type { Sender } from "./sender.js";
import { createGmailSender } from "./smtpSender.js";

export type SenderConfig =
  | { provider: "gmail"; user: string; password: string; from: string }
  | { provider: "resend"; apiKey: string; from: string };

type Env = Record<string, string | undefined>;

const value = (env: Env, name: string) => env[name]?.trim() || undefined;

const DEFAULT_NAME = "IA Diaria";

/** "IA Diaria <a@b.com>" -> "IA Diaria"; a bare address or nothing -> the default name. */
function displayName(from: string | undefined): string {
  const unquoted = from?.replace(/^"(.*)"$/, "$1").trim();
  if (!unquoted) return DEFAULT_NAME;
  const named = unquoted.match(/^(.*?)\s*<[^>]*>$/);
  if (named) return named[1]?.replace(/^"(.*)"$/, "$1").trim() || DEFAULT_NAME;
  return unquoted.includes("@") ? DEFAULT_NAME : unquoted;
}

/**
 * Picks the email provider from the environment. Gmail wins when its app password is set;
 * otherwise Resend. Adding another provider (Buttondown, a verified Resend domain...) only touches this file.
 */
export function resolveSenderConfig(env: Env): SenderConfig {
  const gmailPassword = value(env, "GMAIL_APP_PASSWORD");
  if (gmailPassword) {
    const user = value(env, "GMAIL_USER");
    if (!user) throw new Error("GMAIL_APP_PASSWORD is set but GMAIL_USER is missing (see README, \"Setup\")");
    // Gmail only sends as the authenticated account; another address would look spoofed.
    // Keep the display name from NEWSLETTER_FROM, force the address.
    return { provider: "gmail", user, password: gmailPassword, from: `${displayName(value(env, "NEWSLETTER_FROM"))} <${user}>` };
  }

  const apiKey = value(env, "RESEND_API_KEY");
  const from = value(env, "NEWSLETTER_FROM");
  if (apiKey && from) return { provider: "resend", apiKey, from };

  throw new Error(
    "No email provider configured: set GMAIL_USER and GMAIL_APP_PASSWORD, or RESEND_API_KEY and NEWSLETTER_FROM (see README, \"Setup\")",
  );
}

export function createSenderFromEnv(env: Env): Sender {
  const config = resolveSenderConfig(env);
  return config.provider === "gmail" ? createGmailSender(config) : createResendSender(config);
}
