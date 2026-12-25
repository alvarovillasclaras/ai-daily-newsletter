/**
 * Phase 2 of the scheduled-task mode: validate Claude's draft, render it and send it.
 *   pnpm newsletter:send     -> sends with Resend and saves state (files in out/)
 *   pnpm newsletter:preview  -> writes out/dry/newsletter.html, sends nothing, saves nothing (files in out/dry/)
 * Progress goes to stderr; the last stdout line is the status (DONE).
 */
import { rm } from "node:fs/promises";
import { reportRunFailure } from "../alerts/monitor.js";
import { parseDraft } from "../ai/agentHandoff.js";
import { DraftError } from "../ai/draftError.js";
import { ARCHIVE_DIR, handoffPaths, STATE_PATH } from "../config.js";
import { createFileSender } from "../delivery/fileSender.js";
import { createSenderFromEnv } from "../delivery/senderFromEnv.js";
import { parsePreparedRun } from "../pipeline/prepare.js";
import { publishRun } from "../pipeline/publish.js";
import { archiveIssue } from "../state/issueArchive.js";
import { loadState, saveState, StateStore } from "../state/stateStore.js";
import { withAlerts } from "./alerts.js";
import { isDryRun, loadDotEnv, log, readJsonFile, readRecipients, runCli } from "./env.js";

/** A missing or malformed draft file is the agent's to fix, like any other draft error. */
async function readDraft(path: string, promptPath: string): Promise<unknown> {
  try {
    return await readJsonFile(path, `Write the draft described in ${promptPath} first.`);
  } catch (error) {
    throw new DraftError((error as Error).message);
  }
}

let runId: string | undefined;

async function main(): Promise<void> {
  loadDotEnv();
  const dryRun = isDryRun();
  const paths = handoffPaths(dryRun);

  const run = parsePreparedRun(
    await readJsonFile(paths.pending, `Run "pnpm newsletter:prepare${dryRun ? " --dry-run" : ""}" first.`),
  );
  runId = run.createdAt;
  const draft = parseDraft(await readDraft(paths.draft, paths.prompt));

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
}

runCli(main, async (error) => {
  if (!isDryRun()) await withAlerts((deps) => reportRunFailure({ ...deps, phase: "send", error, runId }));
});
