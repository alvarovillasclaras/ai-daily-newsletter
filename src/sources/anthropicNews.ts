import * as cheerio from "cheerio";
import type { RawItem } from "../domain/types.js";
import { isWithin, NEWS_MAX_AGE_HOURS, truncate, type Http, type Source } from "./source.js";

const SITEMAP_URL = "https://www.anthropic.com/sitemap.xml";
const ARTICLE_PATTERN = /^https:\/\/www\.anthropic\.com\/news\/[^/?#]+$/;

/**
 * Anthropic has no official RSS feed, so we read the sitemap and keep news
 * articles whose `lastmod` is recent. Titles come from each page's Open Graph tags.
 */
export function anthropicNewsSource({ maxAgeHours = NEWS_MAX_AGE_HOURS }: { maxAgeHours?: number } = {}): Source {
  return {
    name: "Anthropic",
    async collect({ http, now, isSeen }) {
      const $ = cheerio.load(await http.text(SITEMAP_URL), { xml: true });
      const recent = $("url")
        .map((_, el) => ({ loc: $(el).find("loc").text().trim(), lastmod: $(el).find("lastmod").text().trim() }))
        .get()
        .filter(({ loc, lastmod }) => ARTICLE_PATTERN.test(loc) && isWithin(new Date(lastmod), now, maxAgeHours))
        // The item id is the URL, so already-sent articles are skipped before fetching their pages.
        .filter(({ loc }) => !isSeen(loc));

      return Promise.all(recent.map(({ loc, lastmod }) => toItem(http, loc, new Date(lastmod))));
    },
  };
}

async function toItem(http: Http, url: string, publishedAt: Date): Promise<RawItem> {
  const slugTitle = (url.split("/").pop() ?? url).replace(/-/g, " ");
  let title = slugTitle;
  let snippet: string | undefined;
  try {
    const $ = cheerio.load(await http.text(url));
    title = $('meta[property="og:title"]').attr("content")?.trim() || $("title").text().trim() || slugTitle;
    snippet = truncate($('meta[property="og:description"]').attr("content"), 500);
  } catch {
    // The sitemap entry is enough to report the article; metadata is a nice-to-have.
  }
  return { id: url, source: "Anthropic", category: "news", title, url, publishedAt, snippet };
}
