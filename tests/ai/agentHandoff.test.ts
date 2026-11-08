import { describe, expect, it } from "vitest";
import { buildAgentInstructions, parseDraft } from "../../src/ai/agentHandoff.js";
import { buildPrompt } from "../../src/ai/digest.js";
import type { RawItem } from "../../src/domain/types.js";

const items: RawItem[] = [{ id: "a", source: "OpenAI", category: "news", title: "GPT update", url: "https://x/a" }];
const validDraft = {
  intro: "Hola",
  top: [{ itemId: "i1", title: "T", summary: "S", whyItMatters: "W" }],
  news: [], apps: [], repos: [], research: [],
};

describe("parseDraft", () => {
  it("accepts a draft that matches the schema", () => {
    expect(parseDraft(validDraft)).toEqual(validDraft);
  });

  it("rejects an invalid draft with a message that points to the broken field", () => {
    const broken = { ...validDraft, top: [{ itemId: "i1", title: "T" }] };
    expect(() => parseDraft(broken)).toThrow(/top/);
  });
});

describe("buildAgentInstructions", () => {
  it("tells the agent where to write, what shape to use, and includes the items", () => {
    const text = buildAgentInstructions(buildPrompt(items, new Date("2026-11-08T06:00:00Z")), "out/draft.json");
    expect(text).toContain("out/draft.json");
    expect(text).toContain('"whyItMatters"');
    expect(text).toContain("[i1]");
    expect(text).toContain("GPT update");
    expect(text).toMatch(/Spanish/);
  });
});
