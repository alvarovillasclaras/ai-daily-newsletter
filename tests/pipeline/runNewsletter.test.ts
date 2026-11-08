import { describe, expect, it, vi } from "vitest";
import type { DigestDraft } from "../../src/ai/digest.js";
import type { OutgoingEmail, Sender } from "../../src/delivery/sender.js";
import type { RawItem } from "../../src/domain/types.js";
import { runNewsletter } from "../../src/pipeline/runNewsletter.js";
import type { Source } from "../../src/sources/source.js";
import { StateStore } from "../../src/state/stateStore.js";
import { fakeHttp } from "../helpers.js";

const now = new Date("2026-11-08T06:00:00Z");
const item = (id: string): RawItem => ({ id, source: "s", category: "news", title: id, url: `https://x/${id}` });
const source = (items: RawItem[]): Source => ({ name: "s", collect: async () => items });

const draftWith = (...ids: string[]): DigestDraft => ({
  intro: "Hola",
  top: ids.map((itemId) => ({ itemId, title: itemId, summary: "s", whyItMatters: "w" })),
  news: [], apps: [], repos: [], research: [],
});

function setup(items: RawItem[], draft: DigestDraft, state = StateStore.empty()) {
  const sent: OutgoingEmail[] = [];
  const sender: Sender = { send: async (email) => void sent.push(email) };
  const generate = vi.fn(async () => draft);
  const run = () =>
    runNewsletter({
      sources: [source(items)],
      http: fakeHttp({}),
      state,
      generate,
      sender,
      recipients: ["a@x.com", "b@x.com"],
      now,
      log: () => {},
    });
  return { sent, generate, state, run };
}

describe("runNewsletter", () => {
  it("sends the digest and marks all fresh items as seen", async () => {
    const { sent, state, run } = setup([item("1"), item("2")], draftWith("i1"));
    const result = await run();

    expect(result.status).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toEqual(["a@x.com", "b@x.com"]);
    expect(state.isSeen("1")).toBe(true);
    expect(state.isSeen("2")).toBe(true);
  });

  it("skips items already seen and does not call Claude when nothing is new", async () => {
    const state = StateStore.empty();
    state.markSeen(["1"], now);
    const { sent, generate, run } = setup([item("1")], draftWith("i1"), state);
    const result = await run();

    expect(result.status).toBe("nothing-new");
    expect(generate).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  it("does not send but marks items as handled when Claude selects no story", async () => {
    const { sent, state, run } = setup([item("1")], draftWith());
    const result = await run();

    expect(result.status).toBe("empty-digest");
    expect(sent).toHaveLength(0);
    // Claude judged them not worth sending; re-evaluating them tomorrow would only add noise
    expect(state.isSeen("1")).toBe(true);
  });

  it("fails before calling Claude when there are no recipients", async () => {
    const generate = vi.fn(async () => draftWith("i1"));
    await expect(
      runNewsletter({
        sources: [source([item("1")])],
        http: fakeHttp({}),
        state: StateStore.empty(),
        generate,
        sender: { send: async () => {} },
        recipients: [],
        now,
        log: () => {},
      }),
    ).rejects.toThrow(/recipients/i);
    expect(generate).not.toHaveBeenCalled();
  });

  it("fails loudly when every source fails", async () => {
    const broken: Source = { name: "b", collect: async () => { throw new Error("down"); } };
    await expect(
      runNewsletter({
        sources: [broken, broken],
        http: fakeHttp({}),
        state: StateStore.empty(),
        generate: async () => draftWith(),
        sender: { send: async () => {} },
        recipients: ["a@x.com"],
        now,
        log: () => {},
      }),
    ).rejects.toThrow(/all 2 sources failed/i);
  });

  it("does not mark items as seen when sending fails", async () => {
    const state = StateStore.empty();
    const failing: Sender = { send: async () => { throw new Error("smtp down"); } };
    await expect(
      runNewsletter({
        sources: [source([item("1")])],
        http: fakeHttp({}),
        state,
        generate: async () => draftWith("i1"),
        sender: failing,
        recipients: ["a@x.com"],
        now,
        log: () => {},
      }),
    ).rejects.toThrow("smtp down");
    expect(state.isSeen("1")).toBe(false);
  });
});
