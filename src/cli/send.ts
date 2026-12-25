/**
 * Phase 2 of the scheduled-task mode: validate Claude's draft, render it and send it.
 *   pnpm newsletter:send     -> sends with Resend and saves state (files in out/)
 *   pnpm newsletter:preview  -> writes out/dry/newsletter.html, sends nothing, saves nothing (files in out/dry/)
 * Progress goes to stderr; the last stdout line is the status (DONE).
 */
import { rm } from "node:fs/promises";
import { parseDraft } from "../ai/agentHandoff.js";
import { ARCHIVE_DIR, handoffPaths, STATE_PATH } from "../config.js";
import { createFileSender } from "../delivery/fileSender.js";
import { createSenderFromEnv } from "../delivery/senderFromEnv.js";
import { parsePreparedRun } from "../pipeline/prepare.js";
import { publishRun } from "../pipeline/publish.js";
import { archiveIssue } from "../state/issueArchive.js";
import { loadState, saveState, StateStore } from "../state/stateStore.js";
import { isDryRun, loadDotEnv, log, readJsonFile, readRecipients, runCli } from "./env.js";

runCli(async () => {
  loadDotEnv();
  const dryRun = isDryRun();
  const paths = handoffPaths(dryRun);

  const run = parsePreparedRun(
    await readJsonFile(paths.pending, `Run "pnpm newsletter:prepare${dryRun ? " --dry-run" : ""}" first.`),
  );
  const draft = parseDraft(await readJsonFile(paths.draft, `Write the draft described in ${paths.prompt} first.`));

  const sender = dryRun ? createFileSender(paths.dir, log) : createSenderFromEnv(process.env);
  const recipients = dryRun ? ["dry-run@localhost"] : readRecipients(log);

  // Start from the state on disk (it may have changed since prepare) and add the page snapshots taken then.
  const state = dryRun ? StateStore.fromJSON(run.state) : await loadState(STATE_PATH);
  state.applySnapshots(run.state.snapshots);

  const result = await publishRun({ run, draft, state, sender, recipients, log, rejectUnknownIds: true });

  if (!dryRun) {
    // Remove the pending run first: from here on a retry fails instead of emailing twice,
    // even if saving the state below fails.
    await Promise.all([paths.pending, paths.prompt, paths.draft].map((path) => rm(path, { force: true })));
    await saveState(STATE_PATH, state);
    if (result.issue) await archiveIssue(ARCHIVE_DIR, result.issue, log);
  }
  console.log(`DONE: ${result.status} (${result.stories} stories)`);
});
