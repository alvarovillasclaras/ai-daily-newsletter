import { describe, expect, it } from "vitest";
import { rssSource } from "../../src/sources/rss.js";
import { fakeContext, fakeHttp } from "../helpers.js";

const feed = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Blog</title>
  <item>
    <title>New model released</title>
    <link>https://example.com/new-model</link>
    <pubDate>Sat, 07 Nov 2026 18:00:00 GMT</pubDate>
    <description>&lt;p&gt;A brand new model with &lt;b&gt;great&lt;/b&gt; results.&lt;/p&gt;</description>
  </item>
  <item>
    <title>Old post</title>
    <link>https://example.com/old</link>
    <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

describe("rssSource", () => {
  it("maps recent feed entries to items and skips old ones", async () => {
    const source = rssSource({ name: "Example", url: "https://example.com/rss", category: "news", maxAgeHours: 36 });
    const items = await source.collect(fakeContext(fakeHttp({ "https://example.com/rss": feed })));

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "https://example.com/new-model",
      source: "Example",
      category: "news",
      title: "New model released",
      url: "https://example.com/new-model",
    });
    expect(items[0]?.snippet).toBe("A brand new model with great results.");
  });
});
