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

/** A page that suddenly has less than this share of its previous lines is considered broken. */
const MIN_CONTENT_RATIO = 0.5;
const MAX_REMEMBERED_LINES = 5000;

interface PageSnapshot {
  /** Number of lines on the last healthy fetch, used to detect degraded pages. */
  count: number;
  /** Fingerprints of every line seen recently, newest first. */
  hashes: string[];
}

function parseSnapshot(raw: string): PageSnapshot {
  const value = JSON.parse(raw) as PageSnapshot | string[];
  return Array.isArray(value) ? { count: value.length, hashes: value } : value;
}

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
 *
 * Defensive rules, because a bad baseline would later dump the whole page as "new":
 * - an empty or sharply shrunk page is rejected and the baseline is kept;
 * - fingerprints are accumulated, so lines that vanish for a day are not reported again.
 */
export function pageWatchSource({ name, url, category = "apps", maxSnippetChars = 3000 }: PageWatchOptions): Source {
  const key = `page:${url}`;
  return {
    name,
    async collect({ http, now, snapshots }) {
      const lines = extractLines(await http.text(url));
      if (lines.length === 0) throw new Error(`${url} returned no content`);

      const raw = snapshots.getSnapshot(key);
      const previous = raw === undefined ? undefined : parseSnapshot(raw);
      if (previous && lines.length < previous.count * MIN_CONTENT_RATIO) {
        throw new Error(`${url} looks degraded (${lines.length} lines, expected about ${previous.count})`);
      }

      const currentHashes = lines.map(hash);
      const known = new Set(previous?.hashes ?? []);
      const hashes = [...new Set([...currentHashes, ...known])].slice(0, MAX_REMEMBERED_LINES);
      snapshots.setSnapshot(key, JSON.stringify({ count: lines.length, hashes } satisfies PageSnapshot));
      if (!previous) return [];

      const added = lines.filter((_, index) => !known.has(currentHashes[index]!));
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
