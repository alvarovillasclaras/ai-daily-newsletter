import { describe, expect, it } from "vitest";
import { githubReposSource } from "../../src/sources/githubRepos.js";
import { fakeContext, fakeHttp } from "../helpers.js";

const repo = (name: string, stars: number) => ({
  full_name: name,
  html_url: `https://github.com/${name}`,
  description: `${name} description`,
  stargazers_count: stars,
  language: "TypeScript",
});

describe("githubReposSource", () => {
  it("searches each topic for recent repos, merges, dedupes and sorts by stars", async () => {
    const http = fakeHttp({
      "https://api.github.com/search/repositories?q=topic%3Allm": { items: [repo("a/one", 500), repo("b/two", 50)] },
      "https://api.github.com/search/repositories?q=topic%3Amcp": { items: [repo("a/one", 500), repo("c/three", 900)] },
    });
    const now = new Date("2026-11-08T06:00:00Z");
    const items = await githubReposSource({ topics: ["llm", "mcp"], days: 7 }).collect(fakeContext(http, now));

    expect(decodeURIComponent(http.calls[0] ?? "")).toContain("created:>2026-11-01");
    expect(items.map((item) => item.url)).toEqual([
      "https://github.com/c/three",
      "https://github.com/a/one",
      "https://github.com/b/two",
    ]);
    expect(items[0]).toMatchObject({ category: "repos", score: 900, title: "c/three" });
    // Popularity travels as a number, never as prose the editor could quote.
    expect(items[0]?.snippet ?? "").not.toMatch(/stars|900/);
  });

  it("collapses clone spam: repos sharing the same description keep only the most starred one", async () => {
    const clone = (name: string, stars: number) => ({
      ...repo(name, stars),
      description: "AI Manus is a general-purpose AI Agent system that supports running various tools.",
    });
    const http = fakeHttp({
      "https://api.github.com/search/repositories": {
        items: [clone("x/ai-manus", 55), clone("y/manus-ai", 56), clone("z/ai_manus", 54), repo("a/real", 40)],
      },
    });
    const items = await githubReposSource({ topics: ["llm"] }).collect(fakeContext(http));
    expect(items.map((item) => item.title)).toEqual(["y/manus-ai", "a/real"]);
  });

  it("fetches a pool large enough that already-sent repos do not hide new ones", async () => {
    const http = fakeHttp({ "https://api.github.com/search/repositories": { items: [] } });
    await githubReposSource({ topics: ["llm"] }).collect(fakeContext(http));
    expect(http.calls[0]).toContain("per_page=30");
  });
});
