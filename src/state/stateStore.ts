import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { canonicalId } from "../domain/types.js";
import type { SnapshotStore } from "../sources/source.js";

export interface StateData {
  version: 1;
  /** id -> ISO date when it was first included */
  seen: Record<string, string>;
  /** source-defined key -> opaque snapshot value */
  snapshots: Record<string, string>;
  /** Headlines of the stories sent, so later issues can skip events already covered. Absent in older files. */
  sent?: SentHeadline[];
}

export interface SentHeadline {
  /** ISO date of the issue that included it */
  date: string;
  title: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Remembers what was already sent so each item appears only once. */
export class StateStore implements SnapshotStore {
  private constructor(private readonly data: StateData) {}

  static empty(): StateStore {
    return new StateStore({ version: 1, seen: {}, snapshots: {}, sent: [] });
  }

  static fromJSON(raw: unknown): StateStore {
    if (!raw || typeof raw !== "object") return StateStore.empty();
    const candidate = raw as Partial<StateData>;
    if (candidate.version !== 1 || typeof candidate.seen !== "object" || typeof candidate.snapshots !== "object") {
      return StateStore.empty();
    }
    const sent = Array.isArray(candidate.sent) ? candidate.sent.filter(isSentHeadline) : [];
    return new StateStore({ version: 1, seen: { ...candidate.seen }, snapshots: { ...candidate.snapshots }, sent });
  }

  toJSON(): StateData {
    return this.data;
  }

  isSeen(id: string): boolean {
    const key = canonicalId(id);
    return key in this.data.seen || `${key}/` in this.data.seen;
  }

  markSeen(ids: Iterable<string>, now: Date): void {
    for (const id of ids) {
      if (!this.isSeen(id)) this.data.seen[id] = now.toISOString();
    }
  }

  recordSent(titles: Iterable<string>, now: Date): void {
    const sent = (this.data.sent ??= []);
    for (const title of titles) sent.push({ date: now.toISOString(), title });
  }

  /** Headlines sent in the last `days` days, newest issue first, as `{ date: "YYYY-MM-DD", title }`. */
  recentHeadlines(now: Date, days: number): SentHeadline[] {
    const limit = now.getTime() - days * DAY_MS;
    return (this.data.sent ?? [])
      .filter((entry) => new Date(entry.date).getTime() >= limit)
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => b.entry.date.localeCompare(a.entry.date) || a.index - b.index)
      .map(({ entry }) => ({ date: entry.date.slice(0, 10), title: entry.title }));
  }

  /** Forget seen ids older than `retentionDays` so the state file does not grow forever. */
  prune(now: Date, retentionDays: number): void {
    const limit = now.getTime() - retentionDays * DAY_MS;
    for (const [id, iso] of Object.entries(this.data.seen)) {
      if (new Date(iso).getTime() < limit) delete this.data.seen[id];
    }
    this.data.sent = (this.data.sent ?? []).filter((entry) => new Date(entry.date).getTime() >= limit);
  }

  getSnapshot(key: string): string | undefined {
    return this.data.snapshots[key];
  }

  setSnapshot(key: string, value: string): void {
    this.data.snapshots[key] = value;
  }

  /** Copies snapshots taken elsewhere (e.g. during the prepare phase) without touching seen ids. */
  applySnapshots(snapshots: Record<string, string>): void {
    Object.assign(this.data.snapshots, snapshots);
  }
}

function isSentHeadline(value: unknown): value is SentHeadline {
  const entry = value as Partial<SentHeadline> | null;
  return typeof entry?.date === "string" && typeof entry.title === "string";
}

export async function loadState(path: string): Promise<StateStore> {
  try {
    return StateStore.fromJSON(JSON.parse(await readFile(path, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return StateStore.empty();
    throw error;
  }
}

export async function saveState(path: string, store: StateStore): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(store.toJSON(), null, 2)}\n`, "utf8");
}
