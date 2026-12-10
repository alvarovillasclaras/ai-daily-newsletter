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
/** A shrunk page that keeps the same size for this many runs in a row is a redesign, not a glitch. */
const DEGRADED_RUNS_TO_ACCEPT = 3;
/** How far (as a share) a degraded run may drift from the streak's size and still count as the same page. */
const DEGRADED_SIZE_TOLERANCE = 0.2;
const MAX_REMEMBERED_LINES = 5000;

interface PageSnapshot {
  /** Number of lines on the last accepted fetch, used to detect degraded pages. */
  count: number;
  /** Fingerprints of every line seen recently, newest first. */
  hashes: string[];
  /** Consecutive rejected runs at a similar size: line count of the first one and how many so far. */
  degraded?: { count: number; runs: number };
}

/** Next state of the degraded streak: it continues only while the page keeps a similar size. */
function nextStreak(streak: PageSnapshot["degraded"], count: number): NonNullable<PageSnapshot["degraded"]> {
  const sameSize = streak !== undefined && Math.abs(count - streak.count) <= streak.count * DEGRADED_SIZE_TOLERANCE;
  return sameSize ? { count: streak.count, runs: streak.runs + 1 } : { count, runs: 1 };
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
 * - an empty page is rejected and the baseline is kept;
 * - a sharply shrunk page is rejected and the baseline is kept, but the streak of such runs
 *   is recorded; once the page keeps a similar size (within 20%) for DEGRADED_RUNS_TO_ACCEPT
 *   runs in a row it is treated as a redesign and its size becomes the new baseline;
 * - a healthy fetch clears that streak;
 * - fingerprints are accumulated, so lines that vanish for a day (or a redesign that keeps
 *   old entries) are not reported again.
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
        const streak = nextStreak(previous.degraded, lines.length);
        if (streak.runs < DEGRADED_RUNS_TO_ACCEPT) {
          // Keep the baseline and its fingerprints untouched; only remember the streak.
          const kept: PageSnapshot = { count: previous.count, hashes: previous.hashes, degraded: streak };
          snapshots.setSnapshot(key, JSON.stringify(kept));
          throw new Error(
            `${url} looks degraded (${lines.length} lines, expected about ${previous.count}) ` +
              `[${streak.runs}/${DEGRADED_RUNS_TO_ACCEPT}]`,
          );
        }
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
