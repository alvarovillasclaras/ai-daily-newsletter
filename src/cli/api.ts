/**
 * API mode: a single process that calls the Claude API directly (needs ANTHROPIC_API_KEY).
 * Kept for running from GitHub Actions or any server. The default setup is the
 * scheduled-task mode (newsletter:prepare + Claude Code + newsletter:send), which needs no API key.
 *   pnpm start:api            -> sends and saves state
 *   pnpm start:api --dry-run  -> writes out/newsletter.html only
 */
import { createClaudeGenerator } from "../ai/claudeGenerator.js";
import { buildSources, DRY_RUN_DIR, STATE_PATH } from "../config.js";
import { createFileSender } from "../delivery/fileSender.js";
import { createResendSender } from "../delivery/resendSender.js";
import { runNewsletter } from "../pipeline/runNewsletter.js";
import { createHttp } from "../sources/http.js";
import { loadState, saveState } from "../state/stateStore.js";
import { isDryRun, loadDotEnv, log, readRecipients, requireEnv, runCli } from "./env.js";

runCli(async () => {
  loadDotEnv();
  const dryRun = isDryRun();
  const sender = dryRun
    ? createFileSender(DRY_RUN_DIR, log)
    : createResendSender({ apiKey: requireEnv("RESEND_API_KEY"), from: requireEnv("NEWSLETTER_FROM") });
  const recipients = dryRun ? ["dry-run@localhost"] : readRecipients();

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
});
