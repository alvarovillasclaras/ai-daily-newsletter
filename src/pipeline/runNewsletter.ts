import { buildDigest, type DraftGenerator } from "../ai/digest.js";
import type { Sender } from "../delivery/sender.js";
import { renderNewsletter } from "../email/render.js";
import type { Http, Source } from "../sources/source.js";
import type { StateStore } from "../state/stateStore.js";
import { collectAll } from "./collect.js";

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
}

/** Collect → filter already-sent → summarize with Claude → render → send → remember. */
export async function runNewsletter(deps: RunDeps): Promise<RunResult> {
  const { sources, http, state, generate, sender, recipients, now, log, seenRetentionDays = 30 } = deps;

  // Fail before spending anything on Claude.
  if (recipients.length === 0) throw new Error("No recipients configured");

  const { items, failures } = await collectAll(sources, { now, http, snapshots: state });
  for (const failure of failures) log(`Source "${failure.source}" failed: ${failure.error}`);
  // A run where nothing works must not look like a quiet day.
  if (sources.length > 0 && failures.length === sources.length) {
    throw new Error(`All ${sources.length} sources failed`);
  }

  const fresh = items.filter((item) => !state.isSeen(item.id));
  log(`Collected ${items.length} items, ${fresh.length} new`);
  if (fresh.length === 0) return { status: "nothing-new", candidates: 0, failures };

  const digest = await buildDigest(fresh, now, generate);
  const storyCount = digest.sections.reduce((total, section) => total + section.stories.length, 0);
  if (storyCount === 0) {
    log("Claude did not select any story; nothing sent");
    return { status: "empty-digest", candidates: fresh.length, failures };
  }

  const email = await renderNewsletter(digest);
  await sender.send({ ...email, to: recipients });
  log(`Sent "${email.subject}" (${storyCount} stories) to ${recipients.length} recipients`);

  // Only after a successful send: discarded items are also marked so they are not re-evaluated tomorrow.
  state.markSeen(
    fresh.map((item) => item.id),
    now,
  );
  state.prune(now, seenRetentionDays);
  return { status: "sent", candidates: fresh.length, failures };
}
