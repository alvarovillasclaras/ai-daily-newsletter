import type { RawItem } from "../domain/types.js";
import { truncate, type Source } from "./source.js";

interface GithubRepo {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  language: string | null;
}

interface GithubOptions {
  topics: string[];
  /** Only repos created in the last `days` days. */
  days?: number;
  /**
   * Results per topic. Must be well above what one issue shows: repos already sent
   * stay at the top of the ranking all week, and new ones are below them.
   */
  perTopic?: number;
  token?: string;
}

/**
 * GitHub "Trending" has no official API, so we approximate it with the Search API:
 * recently created repos in AI topics, sorted by stars.
 */
export function githubReposSource({ topics, days = 7, perTopic = 30, token }: GithubOptions): Source {
  return {
    name: "GitHub",
    async collect({ http, now }) {
      const since = new Date(now.getTime() - days * 24 * 3600 * 1000).toISOString().slice(0, 10);
      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      const byUrl = new Map<string, GithubRepo>();
      for (const topic of topics) {
        const query = encodeURIComponent(`topic:${topic} created:>${since}`);
        const url = `https://api.github.com/search/repositories?q=${query}&sort=stars&order=desc&per_page=${perTopic}`;
        const { items } = await http.json<{ items: GithubRepo[] }>(url, headers);
        for (const repo of items) byUrl.set(repo.html_url, repo);
      }

      // Clone spam: many accounts push the same repo with the same description and bought stars.
      // Keep only the most starred repo per description.
      const seenDescriptions = new Set<string>();
      return [...byUrl.values()]
        .sort((a, b) => b.stargazers_count - a.stargazers_count)
        .filter((repo) => {
          const key = repo.description?.toLowerCase().replace(/\s+/g, " ").trim();
          if (!key) return true;
          if (seenDescriptions.has(key)) return false;
          seenDescriptions.add(key);
          return true;
        })
        .map(
          (repo): RawItem => ({
            id: repo.html_url,
            source: "GitHub",
            category: "repos",
            title: repo.full_name,
            url: repo.html_url,
            score: repo.stargazers_count,
            snippet: truncate(
              `${repo.stargazers_count} stars${repo.language ? `, ${repo.language}` : ""}. ${repo.description ?? ""}`,
              400,
            ),
          }),
        );
    },
  };
}
