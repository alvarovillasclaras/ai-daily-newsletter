import { describe, expect, it } from "vitest";
import { buildDigest, buildPrompt, type DigestDraft } from "../../src/ai/digest.js";
import type { RawItem } from "../../src/domain/types.js";

const items: RawItem[] = [
  { id: "u1", source: "OpenAI", category: "news", title: "GPT update", url: "https://openai.com/a", snippet: "x".repeat(2000) },
  { id: "u2", source: "GitHub", category: "repos", title: "a/repo", url: "https://github.com/a/repo" },
  { id: "u3", source: "Hacker News", category: "community", title: "Cooking tips", url: "https://cook.com" },
];
const now = new Date("2026-11-08T06:00:00Z");

const story = (itemId: string, title = `Título ${itemId}`) => ({
  itemId,
  title,
  summary: "Resumen.",
  whyItMatters: "Importa.",
});

describe("buildPrompt", () => {
  it("lists every item with a short id and truncated snippet", () => {
    const prompt = buildPrompt(items, now);
    expect(prompt.user).toContain("[i1]");
    expect(prompt.user).toContain("[i3]");
    expect(prompt.user).toContain("GPT update");
    expect(prompt.user).not.toContain("x".repeat(700));
    expect(prompt.system).toMatch(/Spanish/);
  });

  it("tells the editor not to mention popularity metrics in the copy", () => {
    const { system } = buildPrompt(items, now);
    expect(system).toMatch(/Do not mention popularity metrics/);
    expect(system).toMatch(/stars/);
    expect(system).toMatch(/points/);
    expect(system).toMatch(/comments/);
    expect(system).not.toMatch(/what, who, numbers/);
  });

  it("shows popularity as a labeled selection signal, not inside the item text", () => {
    const scored: RawItem[] = [{ id: "u9", source: "GitHub", category: "repos", title: "a/repo", url: "https://github.com/a/repo", score: 900 }];
    expect(buildPrompt(scored, now).user).toContain("[i1] (repos · GitHub · popularity 900) a/repo");
    expect(buildPrompt(items, now).user).not.toContain("popularity");
  });

  it("describes tech media and prefers the primary source over coverage of it", () => {
    const { system } = buildPrompt(items, now);
    expect(system).toMatch(/tech media/);
    expect(system).toMatch(/primary source/);
  });
});

describe("buildDigest", () => {
  it("maps draft stories back to their source urls and drops unknown ids", async () => {
    const draft: DigestDraft = {
      intro: "Hoy en IA.",
      top: [story("i1")],
      news: [story("i1"), story("i99")],
      apps: [],
      repos: [story("i2")],
      research: [],
    };
    const digest = await buildDigest(items, now, async () => draft);

    expect(digest.intro).toBe("Hoy en IA.");
    const top = digest.sections.find((s) => s.key === "top");
    expect(top?.stories).toEqual([
      { title: "Título i1", summary: "Resumen.", whyItMatters: "Importa.", url: "https://openai.com/a", source: "OpenAI" },
    ]);
    // i1 already used in "top", i99 does not exist
    expect(digest.sections.find((s) => s.key === "news")?.stories).toEqual([]);
    expect(digest.sections.find((s) => s.key === "repos")?.stories[0]?.url).toBe("https://github.com/a/repo");
  });

  it("enforces per-section limits", async () => {
    const many = Array.from({ length: 10 }, (_, i): RawItem => ({
      id: `n${i}`, source: "s", category: "news", title: `t${i}`, url: `https://n/${i}`,
    }));
    const draft: DigestDraft = {
      intro: "",
      top: many.map((_, i) => story(`i${i + 1}`)),
      news: [], apps: [], repos: [], research: [],
    };
    const digest = await buildDigest(many, now, async () => draft);
    expect(digest.sections.find((s) => s.key === "top")?.stories).toHaveLength(3);
  });

  it("reports whether the digest has any story", async () => {
    const empty: DigestDraft = { intro: "", top: [], news: [], apps: [], repos: [], research: [] };
    const digest = await buildDigest(items, now, async () => empty);
    expect(digest.sections.every((s) => s.stories.length === 0)).toBe(true);
  });
});
