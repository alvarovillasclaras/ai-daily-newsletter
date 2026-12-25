import { describe, expect, it } from "vitest";
import type { RawItem } from "../../src/domain/types.js";
import { prepareRun } from "../../src/pipeline/prepare.js";
import type { Source } from "../../src/sources/source.js";
import { StateStore } from "../../src/state/stateStore.js";
import { fakeHttp } from "../helpers.js";

const now = new Date("2026-11-08T06:00:00Z");
const item = (id: string): RawItem => ({
  id,
  source: "s",
  category: "news",
  title: id,
  url: `https://x/${id}`,
  publishedAt: new Date("2026-11-07T10:00:00Z"),
});
const source = (items: RawItem[]): Source => ({ name: "s", collect: async () => items });

describe("prepareRun", () => {
  it("returns nothing-new when every item was already sent", async () => {
    const state = StateStore.empty();
    state.markSeen(["1"], now);
    const result = await prepareRun({ sources: [source([item("1")])], http: fakeHttp({}), state, now, log: () => {} });
    expect(result.status).toBe("nothing-new");
  });

  it("returns the fresh items, the prompt and a snapshot of the state after collecting", async () => {
    const state = StateStore.empty();
    state.markSeen(["1"], now);
    const snapshotting: Source = {
      name: "page",
      collect: async ({ snapshots }) => {
        snapshots.setSnapshot("page:x", "fingerprints");
        return [item("2")];
      },
    };

    const result = await prepareRun({
      sources: [source([item("1")]), snapshotting],
      http: fakeHttp({}),
      state,
      now,
      log: () => {},
    });

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.run.createdAt).toBe(now.toISOString());
    expect(result.run.items.map((i) => i.id)).toEqual(["2"]);
    expect(result.run.items[0]).not.toHaveProperty("publishedAt");
    expect(result.run.prompt.user).toContain("[i1]");
    expect(StateStore.fromJSON(result.run.state).getSnapshot("page:x")).toBe("fingerprints");
    // the fresh item is not marked as sent yet
    expect(StateStore.fromJSON(result.run.state).isSeen("2")).toBe(false);
  });

  it("is JSON-serializable so it can be handed over through a file", async () => {
    const result = await prepareRun({ sources: [source([item("1")])], http: fakeHttp({}), state: StateStore.empty(), now, log: () => {} });
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("puts the headlines sent in the last 7 days into the prompt", async () => {
    const state = StateStore.empty();
    state.recordSent(["OpenAI presenta Skydive"], new Date("2026-11-07T06:00:00Z"));
    state.recordSent(["Noticia de hace dos semanas"], new Date("2026-10-25T06:00:00Z"));
    const result = await prepareRun({ sources: [source([item("2")])], http: fakeHttp({}), state, now, log: () => {} });
    if (result.status !== "ready") throw new Error("expected ready");
    expect(result.run.prompt.user).toContain("- 2026-11-07: OpenAI presenta Skydive");
    expect(result.run.prompt.user).not.toContain("hace dos semanas");
  });

  it("fails loudly when every source fails", async () => {
    const broken: Source = { name: "b", collect: async () => { throw new Error("down"); } };
    await expect(
      prepareRun({ sources: [broken], http: fakeHttp({}), state: StateStore.empty(), now, log: () => {} }),
    ).rejects.toThrow(/all 1 sources failed/i);
  });
});
