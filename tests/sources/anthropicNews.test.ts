import { describe, expect, it } from "vitest";
import { anthropicNewsSource } from "../../src/sources/anthropicNews.js";
import { StateStore } from "../../src/state/stateStore.js";
import { fakeContext, fakeHttp } from "../helpers.js";

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://www.anthropic.com/news</loc><lastmod>2026-11-07T20:00:00.000Z</lastmod></url>
<url><loc>https://www.anthropic.com/news/claude-new-feature</loc><lastmod>2026-11-07T20:00:00.000Z</lastmod></url>
<url><loc>https://www.anthropic.com/news/old-post</loc><lastmod>2026-10-01T10:00:00.000Z</lastmod></url>
<url><loc>https://www.anthropic.com/careers</loc><lastmod>2026-11-07T20:00:00.000Z</lastmod></url>
</urlset>`;

const article = `<html><head>
<meta property="og:title" content="Introducing a new Claude feature">
<meta property="og:description" content="Claude can now do something useful.">
</head><body></body></html>`;

describe("anthropicNewsSource", () => {
  it("returns recently modified news articles with their Open Graph metadata", async () => {
    const http = fakeHttp({
      "https://www.anthropic.com/sitemap.xml": sitemap,
      "https://www.anthropic.com/news/claude-new-feature": article,
    });
    const items = await anthropicNewsSource().collect(fakeContext(http));

    expect(items).toEqual([
      expect.objectContaining({
        id: "https://www.anthropic.com/news/claude-new-feature",
        source: "Anthropic",
        category: "news",
        title: "Introducing a new Claude feature",
        snippet: "Claude can now do something useful.",
      }),
    ]);
  });

  it("falls back to the slug when the article page cannot be fetched", async () => {
    const http = fakeHttp({ "https://www.anthropic.com/sitemap.xml": sitemap });
    const items = await anthropicNewsSource().collect(fakeContext(http));
    expect(items[0]?.title).toBe("claude new feature");
  });

  it("skips articles that were already sent without downloading their pages", async () => {
    const http = fakeHttp({
      "https://www.anthropic.com/sitemap.xml": sitemap,
      "https://www.anthropic.com/news/claude-new-feature": article,
    });
    const state = StateStore.empty();
    state.markSeen(["https://www.anthropic.com/news/claude-new-feature"], new Date("2026-11-07T21:00:00Z"));

    const items = await anthropicNewsSource().collect(fakeContext(http, undefined, state));

    expect(items).toEqual([]);
    expect(http.calls).toEqual(["https://www.anthropic.com/sitemap.xml"]);
  });

  it("keeps articles modified up to a week ago by default", async () => {
    const weekSitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://www.anthropic.com/news/thursday-post</loc><lastmod>2026-11-05T17:00:00.000Z</lastmod></url>
<url><loc>https://www.anthropic.com/news/stale-post</loc><lastmod>2026-10-23T10:00:00.000Z</lastmod></url>
</urlset>`;
    const http = fakeHttp({ "https://www.anthropic.com/sitemap.xml": weekSitemap });
    const items = await anthropicNewsSource().collect(fakeContext(http));

    expect(items.map((item) => item.id)).toEqual(["https://www.anthropic.com/news/thursday-post"]);
  });
});
