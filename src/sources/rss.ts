import Parser from "rss-parser";
import type { Category, RawItem } from "../domain/types.js";
import { isWithin, NEWS_MAX_AGE_HOURS, truncate, type Source } from "./source.js";

interface RssOptions {
  name: string;
  url: string;
  category: Category;
  maxAgeHours?: number;
  maxItems?: number;
}

/** Generic RSS/Atom source. Only keeps entries published within `maxAgeHours`. */
export function rssSource({ name, url, category, maxAgeHours = NEWS_MAX_AGE_HOURS, maxItems = 15 }: RssOptions): Source {
  const parser = new Parser();
  return {
    name,
    async collect({ http, now }) {
      const feed = await parser.parseString(await http.text(url));
      const items: RawItem[] = [];
      for (const entry of feed.items) {
        const link = entry.link?.trim();
        const publishedAt = entry.isoDate ? new Date(entry.isoDate) : entry.pubDate ? new Date(entry.pubDate) : undefined;
        if (!link || !entry.title || !isWithin(publishedAt, now, maxAgeHours)) continue;
        items.push({
          id: link,
          source: name,
          category,
          title: entry.title.trim(),
          url: link,
          publishedAt,
          snippet: truncate(entry.contentSnippet ?? entry.summary, 500),
        });
      }
      // Feeds are not always newest-first; cap by date so new entries are never cut by older, already-sent ones.
      items.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
      return items.slice(0, maxItems);
    },
  };
}
