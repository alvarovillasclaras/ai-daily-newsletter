import type { RawItem } from "../domain/types.js";
import { truncate, type Source } from "./source.js";

interface DailyPaper {
  publishedAt: string;
  paper: { id: string; title: string; summary: string; upvotes: number };
}

/**
 * Hugging Face Daily Papers: community-curated research, ranked by upvotes.
 * The pool is larger than what one issue shows because papers already sent keep ranking high.
 */
export function hfPapersSource({ limit = 20 } = {}): Source {
  return {
    name: "Hugging Face Papers",
    async collect({ http }) {
      const papers = await http.json<DailyPaper[]>("https://huggingface.co/api/daily_papers");
      return [...papers]
        .sort((a, b) => b.paper.upvotes - a.paper.upvotes)
        .slice(0, limit)
        .map((entry): RawItem => {
          const url = `https://huggingface.co/papers/${entry.paper.id}`;
          return {
            id: url,
            source: "Hugging Face Papers",
            category: "research",
            title: entry.paper.title,
            url,
            publishedAt: new Date(entry.publishedAt),
            score: entry.paper.upvotes,
            snippet: truncate(entry.paper.summary, 500),
          };
        });
    },
  };
}
