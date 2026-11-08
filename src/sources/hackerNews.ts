import type { RawItem } from "../domain/types.js";
import type { Source } from "./source.js";

interface AlgoliaHit {
  objectID: string;
  title: string;
  url: string | null;
  points: number;
  num_comments: number;
  created_at_i: number;
}

/**
 * Top Hacker News stories of the last two days (via the Algolia API).
 * 48h rather than 24h: a story can cross `minPoints` on its second day, and the
 * state store already prevents sending it twice.
 * Not AI-specific on purpose: Claude filters out what is not about AI.
 */
export function hackerNewsSource({ minPoints = 100, hours = 48, limit = 80 } = {}): Source {
  return {
    name: "Hacker News",
    async collect({ http, now }) {
      const since = Math.floor(now.getTime() / 1000) - hours * 3600;
      // fetch percent-encodes ">" in the query string automatically.
      const url =
        `https://hn.algolia.com/api/v1/search?tags=story` +
        `&numericFilters=created_at_i>${since},points>${minPoints}&hitsPerPage=${limit}`;
      const { hits } = await http.json<{ hits: AlgoliaHit[] }>(url);

      return hits.map((hit): RawItem => {
        const discussion = `https://news.ycombinator.com/item?id=${hit.objectID}`;
        const link = hit.url || discussion;
        return {
          id: link,
          source: "Hacker News",
          category: "community",
          title: hit.title,
          url: link,
          publishedAt: new Date(hit.created_at_i * 1000),
          score: hit.points,
          snippet: `${hit.points} points, ${hit.num_comments} comments. Discussion: ${discussion}`,
        };
      });
    },
  };
}
