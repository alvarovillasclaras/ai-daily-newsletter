import { existsSync } from "node:fs";
import { createClaudeGenerator } from "./ai/claudeGenerator.js";
import { buildSources, DRY_RUN_DIR, STATE_PATH } from "./config.js";
import { createFileSender } from "./delivery/fileSender.js";
import { createResendSender } from "./delivery/resendSender.js";
import type { Sender } from "./delivery/sender.js";
import { runNewsletter } from "./pipeline/runNewsletter.js";
import { createHttp } from "./sources/http.js";
import { loadState, saveState } from "./state/stateStore.js";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

async function main(): Promise<void> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const dryRun = process.argv.includes("--dry-run");
  const log = (message: string) => console.log(`[newsletter] ${message}`);

  let sender: Sender;
  let recipients: string[];
  if (dryRun) {
    sender = createFileSender(DRY_RUN_DIR, log);
    recipients = ["dry-run@localhost"];
  } else {
    sender = createResendSender({ apiKey: requireEnv("RESEND_API_KEY"), from: requireEnv("NEWSLETTER_FROM") });
    recipients = requireEnv("NEWSLETTER_RECIPIENTS")
      .split(",")
      .map((address) => address.trim())
      .filter(Boolean);
  }

  const state = await loadState(STATE_PATH);
  const result = await runNewsletter({
    sources: buildSources(process.env),
    http: createHttp(),
    state,
    generate: createClaudeGenerator(),
    sender,
    recipients,
    now: new Date(),
    log,
  });

  // A dry run must not consume items, otherwise the real send would skip them.
  if (!dryRun) await saveState(STATE_PATH, state);
  log(`Done: ${result.status}`);
}

main().catch((error: unknown) => {
  console.error("[newsletter] Failed:", error);
  process.exitCode = 1;
});
