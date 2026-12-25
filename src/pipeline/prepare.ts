import { z } from "zod";
import { buildPrompt, type Prompt } from "../ai/digest.js";
import type { RawItem } from "../domain/types.js";
import { NEWS_MAX_AGE_HOURS, type Http, type Source } from "../sources/source.js";
import type { StateData, StateStore } from "../state/stateStore.js";
import { collectAll, type CollectResult } from "./collect.js";

export type PreparedItem = Omit<RawItem, "publishedAt">;

/**
 * Everything the second phase needs, in plain JSON so it can travel through a file:
 * the prepare step and the publish step may run in different processes, with Claude
 * writing the draft in between.
 */
export interface PreparedRun {
  createdAt: string;
  items: PreparedItem[];
  prompt: Prompt;
  /** State after collecting (page snapshots updated, fresh items not yet marked as sent). */
  state: StateData;
}

const PreparedRunSchema = z.object({
  createdAt: z.iso.datetime(),
  items: z.array(
    z.object({
      id: z.string(),
      source: z.string(),
      category: z.enum(["news", "apps", "repos", "research", "community"]),
      title: z.string(),
      url: z.string(),
      snippet: z.string().optional(),
      score: z.number().optional(),
    }),
  ),
  prompt: z.object({ system: z.string(), user: z.string() }),
  state: z.object({
    version: z.literal(1),
    seen: z.record(z.string(), z.string()),
    snapshots: z.record(z.string(), z.string()),
    sent: z.array(z.object({ date: z.string(), title: z.string() })).optional(),
  }),
});

/** Validates the pending file, so a corrupted one can never overwrite the saved state with an empty one. */
export function parsePreparedRun(raw: unknown): PreparedRun {
  const result = PreparedRunSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`The pending run file is corrupted, run "newsletter:prepare" again:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export type PrepareResult =
  | { status: "nothing-new"; failures: CollectResult["failures"] }
  | { status: "ready"; run: PreparedRun; failures: CollectResult["failures"] };

interface PrepareDeps {
  sources: Source[];
  http: Http;
  state: StateStore;
  now: Date;
  log: (message: string) => void;
}

/** Phase 1: collect, drop what was already sent and build the prompt. No AI involved. */
export async function prepareRun({ sources, http, state, now, log }: PrepareDeps): Promise<PrepareResult> {
  const { items, failures } = await collectAll(sources, { now, http, snapshots: state, isSeen: (id) => state.isSeen(id) });
  for (const failure of failures) log(`Source "${failure.source}" failed: ${failure.error}`);
  // A run where nothing works must not look like a quiet day.
  if (sources.length > 0 && failures.length === sources.length) {
    throw new Error(`All ${sources.length} sources failed`);
  }

  const fresh: PreparedItem[] = items
    .filter((item) => !state.isSeen(item.id))
    .map(({ publishedAt: _publishedAt, ...rest }) => rest);
  log(`Collected ${items.length} items, ${fresh.length} new`);
  if (fresh.length === 0) return { status: "nothing-new", failures };

  return {
    status: "ready",
    failures,
    run: {
      createdAt: now.toISOString(),
      items: fresh,
      // A follow-up article can appear while the original is still inside the collection window.
      prompt: buildPrompt(fresh, now, state.recentHeadlines(now, NEWS_MAX_AGE_HOURS / 24)),
      state: structuredClone(state.toJSON()),
    },
  };
}
