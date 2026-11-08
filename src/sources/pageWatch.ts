import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import type { Category } from "../domain/types.js";
import type { Source } from "./source.js";

interface PageWatchOptions {
  name: string;
  url: string;
  category?: Category;
  maxSnippetChars?: number;
}

const hash = (line: string) => createHash("sha1").update(line).digest("hex").slice(0, 12);

/** Extracts the meaningful text lines of a page, ignoring scripts, styles and navigation. */
export function extractLines(html: string): string[] {
  const $ = cheerio.load(html);
  $("script, style, noscript, nav, header, footer, svg").remove();
  const root = $("main").length ? $("main") : $("body");
  const lines = root
    .find("h1, h2, h3, h4, p, li")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((line) => line.length > 0);
  return [...new Set(lines)];
}

/**
 * Watches a release-notes page that has no feed. It stores a fingerprint of every
 * line and, on the next run, reports only the lines that did not exist before.
 * The first run just records a baseline so we do not dump the whole history.
 */
export function pageWatchSource({ name, url, category = "apps", maxSnippetChars = 3000 }: PageWatchOptions): Source {
  const key = `page:${url}`;
  return {
    name,
    async collect({ http, now, snapshots }) {
      const lines = extractLines(await http.text(url));
      const previous = snapshots.getSnapshot(key);
      snapshots.setSnapshot(key, JSON.stringify(lines.map(hash)));
      if (previous === undefined) return [];

      const known = new Set<string>(JSON.parse(previous) as string[]);
      const added = lines.filter((line) => !known.has(hash(line)));
      if (added.length === 0) return [];

      return [
        {
          id: `${url}#${now.toISOString().slice(0, 10)}`,
          source: name,
          category,
          title: `${name} release notes update`,
          url,
          publishedAt: now,
          snippet: added.join("\n").slice(0, maxSnippetChars),
        },
      ];
    },
  };
}
