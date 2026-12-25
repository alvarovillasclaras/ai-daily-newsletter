import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import type { CollectResult } from "../pipeline/collect.js";

/**
 * What the failure alerts need to remember between runs. Kept apart from state.json, which is
 * only saved after a successful send: failures must be counted precisely when runs go wrong.
 */
const HealthSchema = z.object({
  version: z.literal(1),
  /** Sources failing right now: consecutive days, last day counted, whether the owner was told. */
  failing: z.record(z.string(), z.object({ days: z.number(), lastDay: z.string(), notified: z.boolean() })),
  /** Draft errors of the current run; the agent retries those itself. */
  draftErrors: z.object({ run: z.string(), count: z.number() }).optional(),
  /** Run whose failure was already reported. */
  reportedRun: z.string().optional(),
});

export type Health = z.infer<typeof HealthSchema>;
export type SourceFailure = CollectResult["failures"][number];

export const FAILING_DAYS_TO_ALERT = 3;

export const emptyHealth = (): Health => ({ version: 1, failing: {} });

/** Updates the failing streaks with today's result and returns the sources the owner should hear about. */
export function trackSources(health: Health, failures: SourceFailure[], day: string): SourceFailure[] {
  const previous = health.failing;
  health.failing = {};
  for (const { source } of failures) {
    const entry = previous[source] ?? { days: 0, lastDay: "", notified: false };
    health.failing[source] = entry.lastDay === day ? entry : { ...entry, days: entry.days + 1, lastDay: day };
  }
  return failures.filter(({ source }) => {
    const entry = health.failing[source];
    return entry !== undefined && entry.days >= FAILING_DAYS_TO_ALERT && !entry.notified;
  });
}

/** A missing or damaged file starts from scratch: losing a streak is better than stopping the newsletter. */
export async function loadHealth(path: string): Promise<Health> {
  try {
    return HealthSchema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch {
    return emptyHealth();
  }
}

export async function saveHealth(path: string, health: Health): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(health, null, 2)}\n`, "utf8");
}
