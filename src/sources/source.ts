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
}

/** A source of candidate items. Each source must be independent: one failing must not break others. */
export interface Source {
  name: string;
  collect(ctx: SourceContext): Promise<RawItem[]>;
}

export const HOUR_MS = 60 * 60 * 1000;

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
