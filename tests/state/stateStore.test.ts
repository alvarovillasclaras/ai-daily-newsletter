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

  it("falls back to empty state on malformed JSON shape", () => {
    const restored = StateStore.fromJSON({ nonsense: true });
    expect(restored.isSeen("x")).toBe(false);
  });
});
