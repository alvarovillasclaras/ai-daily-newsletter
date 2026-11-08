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

  it("emits nothing when the page is unchanged", async () => {
    const state = StateStore.empty();
    const source = pageWatchSource({ name: "Example App", url });
    const http = fakeHttp({ [url]: page(["v1"]) });
    await source.collect(fakeContext(http, undefined, state));

    expect(await source.collect(fakeContext(http, undefined, state))).toEqual([]);
  });
});
