/**
 * Phase 1 of the scheduled-task mode: collect sources and leave the work for Claude Code.
 *   pnpm newsletter:prepare            -> real run (files in out/)
 *   pnpm newsletter:prepare --dry-run  -> files in out/dry/, no email settings required, no state saved
 * Progress goes to stderr; the last stdout line is the status (READY / NOTHING_NEW).
 */
import { rm } from "node:fs/promises";
import { buildAgentInstructions } from "../ai/agentHandoff.js";
import { buildSources, handoffPaths, STATE_PATH } from "../config.js";
import { resolveSenderConfig } from "../delivery/senderFromEnv.js";
import { prepareRun } from "../pipeline/prepare.js";
import { createHttp } from "../sources/http.js";
import { loadState, saveState } from "../state/stateStore.js";
import { isDryRun, loadDotEnv, log, readRecipients, runCli, writeText } from "./env.js";

runCli(async () => {
  loadDotEnv();
  const dryRun = isDryRun();
  const paths = handoffPaths(dryRun);
  if (!dryRun) {
    // Check email settings now, before Claude spends any effort on the draft.
    resolveSenderConfig(process.env);
    readRecipients(log);
  }

  // Never reuse files from a previous, possibly failed, run.
  await Promise.all([paths.pending, paths.prompt, paths.draft].map((path) => rm(path, { force: true })));

  const state = await loadState(STATE_PATH);
  const result = await prepareRun({ sources: buildSources(process.env), http: createHttp(), state, now: new Date(), log });

  if (result.status === "nothing-new") {
    // Safe to persist: no item is pending, only page baselines may have changed.
    if (!dryRun) await saveState(STATE_PATH, state);
    console.log("NOTHING_NEW: there are no new items today. Stop here, nothing to send.");
    return;
  }

  await writeText(paths.pending, `${JSON.stringify(result.run, null, 2)}\n`);
  await writeText(paths.prompt, buildAgentInstructions(result.run.prompt, paths.draft));
  console.log(
    `READY: ${result.run.items.length} new items. Read ${paths.prompt}, write the draft to ${paths.draft}, ` +
      `then run "pnpm -s ${dryRun ? "newsletter:preview" : "newsletter:send"}".`,
  );
});
