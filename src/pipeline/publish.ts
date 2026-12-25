import { buildDigest, type DigestDraft } from "../ai/digest.js";
import { DraftError } from "../ai/draftError.js";
import type { Sender } from "../delivery/sender.js";
import { renderNewsletter } from "../email/render.js";
import type { IssueRecord } from "../state/issueArchive.js";
import type { StateStore } from "../state/stateStore.js";
import type { PreparedRun } from "./prepare.js";

interface PublishDeps {
  run: PreparedRun;
  draft: DigestDraft;
  /** State to update once the issue is handled (usually restored from `run.state`). */
  state: StateStore;
  sender: Sender;
  recipients: string[];
  log: (message: string) => void;
  seenRetentionDays?: number;
  /**
   * Fail on any itemId that is not in the run. Use it when an agent writes the draft
   * and can fix it; the API mode tolerates a few bad ids instead of losing the day.
   */
  rejectUnknownIds?: boolean;
}

/**
 * How long sent item ids are remembered. Must exceed every source's collection window
 * (see NEWS_MAX_AGE_HOURS), or an item still being collected would be forgotten and resent.
 */
export const SEEN_RETENTION_DAYS = 30;

const SECTIONS = ["top", "news", "apps", "repos", "research"] as const;

function findUnknownIds(run: PreparedRun, draft: DigestDraft): { total: number; unknown: string[] } {
  const valid = new Set(run.items.map((_, index) => `i${index + 1}`));
  const ids = SECTIONS.flatMap((key) => draft[key].map((entry) => entry.itemId.trim()));
  return { total: ids.length, unknown: [...new Set(ids.filter((id) => !valid.has(id)))] };
}

export interface PublishResult {
  status: "sent" | "empty-digest";
  stories: number;
  /** The issue as sent, for the archive. Absent when nothing was sent. */
  issue?: IssueRecord;
}

/** Phase 2: turn Claude's draft into an email, send it, and remember what was handled. */
export async function publishRun(deps: PublishDeps): Promise<PublishResult> {
  const { run, draft, state, sender, recipients, log, seenRetentionDays = SEEN_RETENTION_DAYS, rejectUnknownIds = false } = deps;
  if (recipients.length === 0) throw new Error("No recipients configured");

  // A draft with stories that all point to non-existent items is a broken draft, not a quiet day:
  // treating it as "nothing to send" would mark every item as handled and lose the issue.
  const { total, unknown } = findUnknownIds(run, draft);
  if (unknown.length > 0 && (rejectUnknownIds || unknown.length === total)) {
    throw new DraftError(
      `Unknown itemId(s) in the draft: ${unknown.map((id) => `"${id}"`).join(", ")}. ` +
        `Use only the ids listed in the prompt (i1 to i${run.items.length}).`,
    );
  }

  const issueDate = new Date(run.createdAt);
  const digest = await buildDigest(run.items, issueDate, async () => draft);
  const stories = digest.sections.reduce((sum, section) => sum + section.stories.length, 0);
  if (stories < total) log(`Left out ${total - stories} of ${total} drafted stories (limits, repeated or unknown ids)`);
  const handled = run.items.map((item) => item.id);

  if (stories === 0) {
    // Claude judged nothing worth sending: mark items as handled so they are not re-evaluated tomorrow.
    log("Claude did not select any story; nothing sent");
    state.markSeen(handled, issueDate);
    state.prune(issueDate, seenRetentionDays);
    return { status: "empty-digest", stories };
  }

  const email = await renderNewsletter(digest);
  await sender.send({ ...email, to: recipients });
  log(`Sent "${email.subject}" (${stories} stories) to ${recipients.length} recipients`);

  // Only after a successful send: discarded items are also marked so they are not re-evaluated tomorrow.
  state.markSeen(handled, issueDate);
  state.recordSent(digest.sections.flatMap((section) => section.stories.map((story) => story.title)), issueDate);
  state.prune(issueDate, seenRetentionDays);
  const issue: IssueRecord = {
    date: run.createdAt,
    intro: digest.intro,
    sections: Object.fromEntries(digest.sections.map((section) => [section.key, section.stories])),
    candidates: run.items.map(({ source, category, title, url }) => ({ source, category, title, url })),
  };
  return { status: "sent", stories, issue };
}
