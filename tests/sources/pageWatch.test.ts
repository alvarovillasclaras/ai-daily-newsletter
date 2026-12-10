import { describe, expect, it } from "vitest";
import { pageWatchSource } from "../../src/sources/pageWatch.js";
import { StateStore } from "../../src/state/stateStore.js";
import { fakeContext, fakeHttp } from "../helpers.js";

const page = (entries: string[]) =>
  `<html><body><nav><li>Menu</li></nav><main><h1>Release notes</h1>${entries
    .map((entry) => `<h2>${entry}</h2><p>Details about ${entry}</p>`)
    .join("")}</main><script>var x = 1;</script></body></html>`;

const url = "https://example.com/release-notes";

describe("pageWatchSource", () => {
  it("stores a baseline on first run without emitting items", async () => {
    const state = StateStore.empty();
    const source = pageWatchSource({ name: "Example App", url });
    const items = await source.collect(fakeContext(fakeHttp({ [url]: page(["v1"]) }), undefined, state));

    expect(items).toEqual([]);
    expect(state.getSnapshot(`page:${url}`)).toBeDefined();
  });

  it("emits only the new lines when the page changes", async () => {
    const state = StateStore.empty();
    const source = pageWatchSource({ name: "Example App", url });
    await source.collect(fakeContext(fakeHttp({ [url]: page(["v1"]) }), undefined, state));

    const items = await source.collect(fakeContext(fakeHttp({ [url]: page(["v2", "v1"]) }), undefined, state));

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ source: "Example App", category: "apps", url });
    expect(items[0]?.id).toBe(`${url}#2026-11-08`);
    expect(items[0]?.snippet).toBe("v2\nDetails about v2");
  });

  it("rejects an empty page without touching the baseline", async () => {
    const state = StateStore.empty();
    const source = pageWatchSource({ name: "Example App", url });
    await source.collect(fakeContext(fakeHttp({ [url]: page(["v1"]) }), undefined, state));
    const baseline = state.getSnapshot(`page:${url}`);

    await expect(
      source.collect(fakeContext(fakeHttp({ [url]: "<html><body><main></main></body></html>" }), undefined, state)),
    ).rejects.toThrow(/no content/i);
    expect(state.getSnapshot(`page:${url}`)).toBe(baseline);
  });

  it("rejects a page that lost most of its content and does not dump history afterwards", async () => {
    const state = StateStore.empty();
    const source = pageWatchSource({ name: "Example App", url });
    const full = page(["v1", "v2", "v3", "v4", "v5"]);
    await source.collect(fakeContext(fakeHttp({ [url]: full }), undefined, state));

    await expect(
      source.collect(fakeContext(fakeHttp({ [url]: page(["v5"]) }), undefined, state)),
    ).rejects.toThrow(/degraded/i);

    expect(await source.collect(fakeContext(fakeHttp({ [url]: full }), undefined, state))).toEqual([]);
  });

  it("remembers lines that temporarily disappear so they are not reported again", async () => {
    const state = StateStore.empty();
    const source = pageWatchSource({ name: "Example App", url });
    await source.collect(fakeContext(fakeHttp({ [url]: page(["v1", "v2", "v3"]) }), undefined, state));
    await source.collect(fakeContext(fakeHttp({ [url]: page(["v1", "v2"]) }), undefined, state));

    expect(await source.collect(fakeContext(fakeHttp({ [url]: page(["v1", "v2", "v3"]) }), undefined, state))).toEqual([]);
  });

  describe("when the page stays shrunk", () => {
    const key = `page:${url}`;
    // 21 lines: the title plus a heading and a paragraph per entry.
    const full = page(["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9", "v10"]);
    // 5 lines, three of them already known from the full page.
    const redesigned = page(["v1", "new"]);
    const stored = (state: StateStore) =>
      JSON.parse(state.getSnapshot(key)!) as { count: number; hashes: string[]; degraded?: unknown };
    const run = (state: StateStore, html: string) =>
      pageWatchSource({ name: "Example App", url }).collect(fakeContext(fakeHttp({ [url]: html }), undefined, state));

    it("rejects two consecutive degraded runs and keeps the baseline count", async () => {
      const state = StateStore.empty();
      await run(state, full);
      const baselineHashes = stored(state).hashes;

      await expect(run(state, redesigned)).rejects.toThrow("looks degraded (5 lines, expected about 21) [1/3]");
      await expect(run(state, redesigned)).rejects.toThrow("looks degraded (5 lines, expected about 21) [2/3]");

      expect(stored(state).count).toBe(21);
      expect(stored(state).hashes).toEqual(baselineHashes);
    });

    it("accepts the new size on the third consistent degraded run and emits only unknown lines", async () => {
      const state = StateStore.empty();
      await run(state, full);
      await expect(run(state, redesigned)).rejects.toThrow(/degraded/);
      await expect(run(state, page(["v2", "new"]))).rejects.toThrow(/degraded/);

      const items = await run(state, redesigned);

      expect(items).toHaveLength(1);
      expect(items[0]?.snippet).toBe("new\nDetails about new");
      expect(stored(state).count).toBe(5);
      expect(stored(state).degraded).toBeUndefined();
      expect(await run(state, redesigned)).toEqual([]);
    });

    it("restarts the streak when a degraded run differs by more than 20% from it", async () => {
      const state = StateStore.empty();
      await run(state, full);
      await expect(run(state, redesigned)).rejects.toThrow(/\[1\/3\]/);
      await expect(run(state, redesigned)).rejects.toThrow(/\[2\/3\]/);

      // 7 lines instead of 5: not the same shrunk page.
      await expect(run(state, page(["v1", "v2", "new"]))).rejects.toThrow(
        "looks degraded (7 lines, expected about 21) [1/3]",
      );
      expect(stored(state).count).toBe(21);
    });

    it("clears the streak after a healthy run", async () => {
      const state = StateStore.empty();
      await run(state, full);
      await expect(run(state, redesigned)).rejects.toThrow(/\[1\/3\]/);
      await expect(run(state, redesigned)).rejects.toThrow(/\[2\/3\]/);

      expect(await run(state, full)).toEqual([]);
      expect(stored(state).degraded).toBeUndefined();

      await expect(run(state, redesigned)).rejects.toThrow(/\[1\/3\]/);
    });

    it("still reads snapshots stored before the streak existed", async () => {
      const state = StateStore.empty();
      await run(state, full);
      const { count, hashes } = stored(state);
      state.setSnapshot(key, JSON.stringify({ count, hashes }));

      await expect(run(state, redesigned)).rejects.toThrow(/\[1\/3\]/);
    });
  });

  it("emits nothing when the page is unchanged", async () => {
    const state = StateStore.empty();
    const source = pageWatchSource({ name: "Example App", url });
    const http = fakeHttp({ [url]: page(["v1"]) });
    await source.collect(fakeContext(http, undefined, state));

    expect(await source.collect(fakeContext(http, undefined, state))).toEqual([]);
  });
});
