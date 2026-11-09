import { describe, expect, it } from "vitest";
import { hackerNewsSource } from "../../src/sources/hackerNews.js";
import { fakeContext, fakeHttp } from "../helpers.js";

describe("hackerNewsSource", () => {
  it("queries the last two days of popular stories and maps hits", async () => {
    const http = fakeHttp({
      "https://hn.algolia.com/api/v1/search": {
        hits: [
          { objectID: "1", title: "Show HN: local LLM runner", url: "https://github.com/x/runner", points: 320, num_comments: 80, created_at_i: 1762560000 },
          { objectID: "2", title: "Ask HN: AI agents?", url: null, points: 150, num_comments: 200, created_at_i: 1762560000 },
        ],
      },
    });
    const now = new Date("2026-11-08T06:00:00Z");
    const items = await hackerNewsSource({ minPoints: 100 }).collect(fakeContext(http, now));

    // 48h so stories that cross the points threshold on their second day are not lost
    const since = Math.floor(now.getTime() / 1000) - 48 * 3600;
    expect(http.calls[0]).toContain(`created_at_i>${since}`);
    expect(http.calls[0]).toContain("points>100");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ id: "https://github.com/x/runner", category: "community", score: 320 });
    expect(items[1]?.url).toBe("https://news.ycombinator.com/item?id=2");
    // Popularity travels as a number, never as prose the editor could quote.
    expect(items[1]?.score).toBe(150);
    expect(items[1]?.snippet ?? "").not.toMatch(/points|comments|150/);
  });
});
