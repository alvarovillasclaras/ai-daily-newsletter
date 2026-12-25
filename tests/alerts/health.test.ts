import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { emptyHealth, loadHealth, saveHealth, trackSources, type Health } from "../../src/alerts/health.js";

const failure = { source: "Wired", error: "HTTP 500" };
const runDays = (days: string[], health: Health = emptyHealth()) => {
  let due: string[] = [];
  for (const day of days) due = trackSources(health, [failure], day).map((entry) => entry.source);
  return { health, due };
};

describe("trackSources", () => {
  it("reports a source on its third consecutive failing day, not before", () => {
    expect(runDays(["2026-12-01"]).due).toEqual([]);
    expect(runDays(["2026-12-01", "2026-12-02"]).due).toEqual([]);
    expect(runDays(["2026-12-01", "2026-12-02", "2026-12-03"]).due).toEqual(["Wired"]);
  });

  it("counts several runs on the same day once", () => {
    expect(runDays(["2026-12-01", "2026-12-01", "2026-12-01"]).due).toEqual([]);
  });

  it("starts over when the source works again", () => {
    const { health } = runDays(["2026-12-01", "2026-12-02"]);
    trackSources(health, [], "2026-12-03");
    expect(runDays(["2026-12-04"], health).due).toEqual([]);
  });

  it("keeps reporting until the alert is marked as delivered, then stays quiet", () => {
    const { health } = runDays(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(runDays(["2026-12-04"], health).due).toEqual(["Wired"]);
    health.failing.Wired!.notified = true;
    expect(runDays(["2026-12-05"], health).due).toEqual([]);
  });
});

describe("health file", () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "health-")); });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("survives a round trip", async () => {
    const { health } = runDays(["2026-12-01"]);
    health.reportedRun = "r";
    await saveHealth(join(dir, "data/health.json"), health);
    expect(await loadHealth(join(dir, "data/health.json"))).toEqual(health);
  });

  it("starts empty when the file is missing or corrupted: it must never stop the newsletter", async () => {
    expect(await loadHealth(join(dir, "none.json"))).toEqual(emptyHealth());
    await writeFile(join(dir, "bad.json"), "{oops");
    expect(await loadHealth(join(dir, "bad.json"))).toEqual(emptyHealth());
    await writeFile(join(dir, "shape.json"), '{"version":1,"failing":{"Wired":3}}');
    expect(await loadHealth(join(dir, "shape.json"))).toEqual(emptyHealth());
  });
});
