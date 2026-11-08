import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { SnapshotStore } from "../sources/source.js";

export interface StateData {
  version: 1;
  /** id -> ISO date when it was first included */
  seen: Record<string, string>;
  /** source-defined key -> opaque snapshot value */
  snapshots: Record<string, string>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Remembers what was already sent so each item appears only once. */
export class StateStore implements SnapshotStore {
  private constructor(private readonly data: StateData) {}

  static empty(): StateStore {
    return new StateStore({ version: 1, seen: {}, snapshots: {} });
  }

  static fromJSON(raw: unknown): StateStore {
    if (!raw || typeof raw !== "object") return StateStore.empty();
    const candidate = raw as Partial<StateData>;
    if (candidate.version !== 1 || typeof candidate.seen !== "object" || typeof candidate.snapshots !== "object") {
      return StateStore.empty();
    }
    return new StateStore({ version: 1, seen: { ...candidate.seen }, snapshots: { ...candidate.snapshots } });
  }

  toJSON(): StateData {
    return this.data;
  }

  isSeen(id: string): boolean {
    return id in this.data.seen;
  }

  markSeen(ids: Iterable<string>, now: Date): void {
    for (const id of ids) {
      this.data.seen[id] ??= now.toISOString();
    }
  }

  /** Forget seen ids older than `retentionDays` so the state file does not grow forever. */
  prune(now: Date, retentionDays: number): void {
    const limit = now.getTime() - retentionDays * DAY_MS;
    for (const [id, iso] of Object.entries(this.data.seen)) {
      if (new Date(iso).getTime() < limit) delete this.data.seen[id];
    }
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
