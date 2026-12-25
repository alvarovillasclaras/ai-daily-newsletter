/**
 * API mode: a single process that calls the Claude API directly (needs ANTHROPIC_API_KEY).
 * Kept for running from GitHub Actions or any server. The default setup is the
 * scheduled-task mode (newsletter:prepare + Claude Code + newsletter:send), which needs no API key.
 *   pnpm start:api            -> sends and saves state
 *   pnpm start:api --dry-run  -> writes out/newsletter.html only
 */
import { createClaudeGenerator } from "../ai/claudeGenerator.js";
import { ARCHIVE_DIR, buildSources, DRY_RUN_DIR, STATE_PATH } from "../config.js";
import { createFileSender } from "../delivery/fileSender.js";
import { createSenderFromEnv } from "../delivery/senderFromEnv.js";
import { runNewsletter } from "../pipeline/runNewsletter.js";
import { createHttp } from "../sources/http.js";
import { archiveIssue } from "../state/issueArchive.js";
import { loadState, saveState } from "../state/stateStore.js";
import { isDryRun, loadDotEnv, log, readRecipients, runCli } from "./env.js";

runCli(async () => {
  loadDotEnv();
  const dryRun = isDryRun();
  const sender = dryRun ? createFileSender(DRY_RUN_DIR, log) : createSenderFromEnv(process.env);
  const recipients = dryRun ? ["dry-run@localhost"] : readRecipients(log);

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
  if (!dryRun) {
    await saveState(STATE_PATH, state);
    if (result.issue) await archiveIssue(ARCHIVE_DIR, result.issue, log);
  }
  log(`Done: ${result.status}`);
});
