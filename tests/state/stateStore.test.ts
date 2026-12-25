import { describe, expect, it } from "vitest";
import { StateStore } from "../../src/state/stateStore.js";

const now = new Date("2026-11-08T06:00:00Z");

describe("StateStore", () => {
  it("starts empty", () => {
    const store = StateStore.empty();
    expect(store.isSeen("https://a.com")).toBe(false);
    expect(store.getSnapshot("page")).toBeUndefined();
  });

  it("remembers seen ids", () => {
    const store = StateStore.empty();
    store.markSeen(["https://a.com", "https://b.com"], now);
    expect(store.isSeen("https://a.com")).toBe(true);
    expect(store.isSeen("https://c.com")).toBe(false);
  });

  it("prunes seen ids older than the retention window", () => {
    const store = StateStore.empty();
    store.markSeen(["old"], new Date("2026-09-01T00:00:00Z"));
    store.markSeen(["recent"], new Date("2026-11-01T00:00:00Z"));
    store.prune(now, 30);
    expect(store.isSeen("old")).toBe(false);
    expect(store.isSeen("recent")).toBe(true);
  });

  it("stores snapshots", () => {
    const store = StateStore.empty();
    store.setSnapshot("page", "abc");
    expect(store.getSnapshot("page")).toBe("abc");
  });

  it("applies snapshots from another state without dropping its own seen ids", () => {
    const store = StateStore.empty();
    store.markSeen(["kept"], now);
    store.setSnapshot("page:a", "old");
    store.applySnapshots({ "page:a": "new", "page:b": "b" });
    expect(store.isSeen("kept")).toBe(true);
    expect(store.getSnapshot("page:a")).toBe("new");
    expect(store.getSnapshot("page:b")).toBe("b");
  });

  it("round-trips through JSON", () => {
    const store = StateStore.empty();
    store.markSeen(["x"], now);
    store.setSnapshot("page", "abc");
    const restored = StateStore.fromJSON(JSON.parse(JSON.stringify(store.toJSON())));
    expect(restored.isSeen("x")).toBe(true);
    expect(restored.getSnapshot("page")).toBe("abc");
  });

  it("treats an id with or without a trailing slash as the same item", () => {
    const store = StateStore.empty();
    store.markSeen(["https://openai.com/index/meet-skydive/"], now);
    expect(store.isSeen("https://openai.com/index/meet-skydive")).toBe(true);
    store.markSeen(["https://a.com/post"], now);
    expect(store.isSeen("https://a.com/post/")).toBe(true);
  });

  it("remembers the headlines sent in recent issues, newest first", () => {
    const store = StateStore.empty();
    store.recordSent(["Llega Skydive", "Gemini Agent"], new Date("2026-11-07T06:00:00Z"));
    store.recordSent(["Mistral recauda"], new Date("2026-11-08T06:00:00Z"));
    store.recordSent(["Muy antiguo"], new Date("2026-10-20T06:00:00Z"));
    expect(store.recentHeadlines(now, 7)).toEqual([
      { date: "2026-11-08", title: "Mistral recauda" },
      { date: "2026-11-07", title: "Llega Skydive" },
      { date: "2026-11-07", title: "Gemini Agent" },
    ]);
  });

  it("keeps sent headlines through JSON and prunes them with the retention window", () => {
    const store = StateStore.empty();
    store.recordSent(["Viejo"], new Date("2026-09-01T00:00:00Z"));
    store.recordSent(["Nuevo"], new Date("2026-11-07T00:00:00Z"));
    store.prune(now, 30);
    const restored = StateStore.fromJSON(JSON.parse(JSON.stringify(store.toJSON())));
    expect(restored.recentHeadlines(now, 365).map((h) => h.title)).toEqual(["Nuevo"]);
  });

  it("loads a state saved before sent headlines existed", () => {
    const restored = StateStore.fromJSON({ version: 1, seen: { x: now.toISOString() }, snapshots: {} });
    expect(restored.isSeen("x")).toBe(true);
    expect(restored.recentHeadlines(now, 7)).toEqual([]);
  });

  it("falls back to empty state on malformed JSON shape", () => {
    const restored = StateStore.fromJSON({ nonsense: true });
    expect(restored.isSeen("x")).toBe(false);
  });
});
