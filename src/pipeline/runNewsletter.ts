import type { DraftGenerator } from "../ai/digest.js";
import type { Sender } from "../delivery/sender.js";
import type { Http, Source } from "../sources/source.js";
import type { IssueRecord } from "../state/issueArchive.js";
import type { StateStore } from "../state/stateStore.js";
import { prepareRun } from "./prepare.js";
import { publishRun } from "./publish.js";

export interface RunDeps {
  sources: Source[];
  http: Http;
  state: StateStore;
  generate: DraftGenerator;
  sender: Sender;
  recipients: string[];
  now: Date;
  log: (message: string) => void;
  seenRetentionDays?: number;
}

export type RunStatus = "sent" | "nothing-new" | "empty-digest";

export interface RunResult {
  status: RunStatus;
  candidates: number;
  failures: { source: string; error: string }[];
  /** The issue as sent, for the archive. Absent when nothing was sent. */
  issue?: IssueRecord;
}

/**
 * Single-process run (API mode): prepare → generate the draft with a DraftGenerator → publish.
 * The scheduled-task mode runs the same two phases as separate commands, with Claude Code
 * writing the draft in between.
 */
export async function runNewsletter(deps: RunDeps): Promise<RunResult> {
  const { sources, http, state, generate, sender, recipients, now, log, seenRetentionDays } = deps;
  // Fail before spending anything on Claude.
  if (recipients.length === 0) throw new Error("No recipients configured");

  const prepared = await prepareRun({ sources, http, state, now, log });
  if (prepared.status === "nothing-new") {
    return { status: "nothing-new", candidates: 0, failures: prepared.failures };
  }

  const draft = await generate(prepared.run.prompt);
  const result = await publishRun({ run: prepared.run, draft, state, sender, recipients, log, seenRetentionDays });
  return { status: result.status, candidates: prepared.run.items.length, failures: prepared.failures, issue: result.issue };
}
