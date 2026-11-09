import type { RawItem } from "../domain/types.js";

/** Minimal HTTP port so sources can be tested without the network. */
export interface Http {
  text(url: string, headers?: Record<string, string>): Promise<string>;
  json<T>(url: string, headers?: Record<string, string>): Promise<T>;
}

/** Persistent key/value storage a source can use to remember what it saw last time. */
export interface SnapshotStore {
  getSnapshot(key: string): string | undefined;
  setSnapshot(key: string, value: string): void;
}

export interface SourceContext {
  now: Date;
  http: Http;
  snapshots: SnapshotStore;
  /**
   * Whether an item id was already sent. Prepare drops seen items anyway; sources use this
   * only to skip expensive per-item work (e.g. fetching a page) for items that will be dropped.
   */
  isSeen(id: string): boolean;
}

/** A source of candidate items. Each source must be independent: one failing must not break others. */
export interface Source {
  name: string;
  collect(ctx: SourceContext): Promise<RawItem[]>;
}

export const HOUR_MS = 60 * 60 * 1000;

/**
 * Default age window for official news. Seen ids in state already prevent repeats,
 * so the window only needs to outlast gaps between runs (weekends, missed days).
 * Must stay below SEEN_RETENTION_DAYS (pipeline/publish.ts); a test enforces it.
 */
export const NEWS_MAX_AGE_HOURS = 7 * 24;

export function truncate(text: string | undefined, max: number): string | undefined {
  if (!text) return undefined;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function isWithin(date: Date | undefined, now: Date, maxAgeHours: number): boolean {
  if (!date || Number.isNaN(date.getTime())) return false;
  return now.getTime() - date.getTime() <= maxAgeHours * HOUR_MS;
}
