import { describe, expect, it } from "vitest";
import { DraftError } from "../../src/ai/draftError.js";
import { buildPrompt, type DigestDraft } from "../../src/ai/digest.js";
import type { OutgoingEmail, Sender } from "../../src/delivery/sender.js";
import type { RawItem } from "../../src/domain/types.js";
import type { PreparedRun } from "../../src/pipeline/prepare.js";
import { publishRun } from "../../src/pipeline/publish.js";
import { StateStore } from "../../src/state/stateStore.js";

const createdAt = new Date("2026-11-08T06:00:00Z");
const items: RawItem[] = [
  { id: "a", source: "OpenAI", category: "news", title: "A", url: "https://x/a" },
  { id: "b", source: "GitHub", category: "repos", title: "B", url: "https://x/b" },
];
const run: PreparedRun = {
  createdAt: createdAt.toISOString(),
  items,
  prompt: buildPrompt(items, createdAt),
  state: StateStore.empty().toJSON(),
};

const draft = (...ids: string[]): DigestDraft => ({
  intro: "Hola",
  top: ids.map((itemId) => ({ itemId, title: `T ${itemId}`, summary: "s", whyItMatters: "w" })),
  news: [], apps: [], repos: [], research: [],
});

function capture(): Sender & { sent: OutgoingEmail[] } {
  const sent: OutgoingEmail[] = [];
  return { sent, send: async (email) => void sent.push(email) };
}

describe("publishRun", () => {
  it("renders, sends and marks every prepared item as sent", async () => {
    const sender = capture();
    const state = StateStore.fromJSON(run.state);
    const result = await publishRun({ run, draft: draft("i1"), state, sender, recipients: ["a@x.com"], log: () => {} });

    expect(result.status).toBe("sent");
    expect(sender.sent[0]?.html).toContain("https://x/a");
    expect(sender.sent[0]?.subject).toContain("8 nov 2026");
    expect(state.isSeen("a")).toBe(true);
    expect(state.isSeen("b")).toBe(true);
  });

  it("remembers the headlines it sent, so later issues can skip the same events", async () => {
    const state = StateStore.fromJSON(run.state);
    await publishRun({ run, draft: draft("i1", "i2"), state, sender: capture(), recipients: ["a@x.com"], log: () => {} });
    expect(state.recentHeadlines(createdAt, 7)).toEqual([
      { date: "2026-11-08", title: "T i1" },
      { date: "2026-11-08", title: "T i2" },
    ]);
  });

  it("returns a record of the sent issue with its stories and every candidate", async () => {
    const result = await publishRun({
      run, draft: draft("i1"), state: StateStore.empty(), sender: capture(), recipients: ["a@x.com"], log: () => {},
    });
    expect(result.issue).toEqual({
      date: "2026-11-08T06:00:00.000Z",
      intro: "Hola",
      sections: {
        top: [{ title: "T i1", summary: "s", whyItMatters: "w", url: "https://x/a", source: "OpenAI" }],
        news: [], apps: [], repos: [], research: [],
      },
      candidates: [
        { source: "OpenAI", category: "news", title: "A", url: "https://x/a" },
        { source: "GitHub", category: "repos", title: "B", url: "https://x/b" },
      ],
    });
    expect(JSON.stringify(result.issue)).not.toContain("a@x.com");
  });

  it("logs how many drafted stories were left out", async () => {
    const logs: string[] = [];
    await publishRun({
      run, draft: draft("i1", "i1"), state: StateStore.empty(), sender: capture(), recipients: ["a@x.com"],
      log: (message) => logs.push(message),
    });
    expect(logs.join("\n")).toContain("Left out 1 of 2 drafted stories");
  });

  it("sends nothing but marks items as handled when Claude found nothing worth sending", async () => {
    const sender = capture();
    const state = StateStore.fromJSON(run.state);
    const result = await publishRun({ run, draft: draft(), state, sender, recipients: ["a@x.com"], log: () => {} });

    expect(result.status).toBe("empty-digest");
    expect(result.issue).toBeUndefined();
    expect(sender.sent).toHaveLength(0);
    expect(state.isSeen("a")).toBe(true);
    expect(state.recentHeadlines(createdAt, 7)).toEqual([]);
  });

  it("leaves the state untouched when sending fails", async () => {
    const state = StateStore.fromJSON(run.state);
    const failing: Sender = { send: async () => { throw new Error("smtp down"); } };
    await expect(
      publishRun({ run, draft: draft("i1"), state, sender: failing, recipients: ["a@x.com"], log: () => {} }),
    ).rejects.toThrow("smtp down");
    expect(state.isSeen("a")).toBe(false);
    expect(state.recentHeadlines(createdAt, 7)).toEqual([]);
  });

  it("rejects a draft whose item ids do not exist instead of burning the day's items", async () => {
    const sender = capture();
    const state = StateStore.fromJSON(run.state);
    await expect(
      publishRun({ run, draft: draft("1", "item-2"), state, sender, recipients: ["a@x.com"], log: () => {} }),
    ).rejects.toThrow(/unknown itemId.*"1".*"item-2"/i);
    expect(sender.sent).toHaveLength(0);
    expect(state.isSeen("a")).toBe(false);
  });

  it("can be strict about any unknown id, so an agent fixes the draft", async () => {
    await expect(
      publishRun({
        run,
        draft: draft("i1", "i9"),
        state: StateStore.fromJSON(run.state),
        sender: capture(),
        recipients: ["a@x.com"],
        log: () => {},
        rejectUnknownIds: true,
      }),
    ).rejects.toThrow(/"i9"/);
    await expect(
      publishRun({ run, draft: draft("i9"), state: StateStore.empty(), sender: capture(), recipients: ["a@x.com"], log: () => {} }),
    ).rejects.toBeInstanceOf(DraftError);
  });

  it("refuses to run without recipients", async () => {
    await expect(
      publishRun({ run, draft: draft("i1"), state: StateStore.empty(), sender: capture(), recipients: [], log: () => {} }),
    ).rejects.toThrow(/recipients/i);
  });
});
