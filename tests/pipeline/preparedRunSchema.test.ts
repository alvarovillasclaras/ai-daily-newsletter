import { describe, expect, it } from "vitest";
import { buildPrompt } from "../../src/ai/digest.js";
import { parsePreparedRun, type PreparedRun } from "../../src/pipeline/prepare.js";
import { StateStore } from "../../src/state/stateStore.js";

const items = [{ id: "a", source: "OpenAI", category: "news" as const, title: "A", url: "https://x/a" }];
const valid: PreparedRun = {
  createdAt: "2026-11-08T06:00:00.000Z",
  items,
  prompt: buildPrompt(items, new Date("2026-11-08T06:00:00Z")),
  state: StateStore.empty().toJSON(),
};

describe("parsePreparedRun", () => {
  it("accepts a well-formed pending run", () => {
    expect(parsePreparedRun(valid)).toEqual(valid);
  });

  it("keeps the sent headlines stored in the state", () => {
    const state = StateStore.empty();
    state.recordSent(["Titular"], new Date("2026-11-07T06:00:00Z"));
    const withSent = { ...valid, state: state.toJSON() };
    expect(parsePreparedRun(JSON.parse(JSON.stringify(withSent)))).toEqual(withSent);
  });

  it("rejects a pending run without state, so a broken file can never wipe the saved state", () => {
    const { state: _state, ...withoutState } = valid;
    expect(() => parsePreparedRun(withoutState)).toThrow(/pending/i);
  });
});
