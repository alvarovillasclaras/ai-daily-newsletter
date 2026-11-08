import { anthropicNewsSource } from "./sources/anthropicNews.js";
import { githubReposSource } from "./sources/githubRepos.js";
import { hackerNewsSource } from "./sources/hackerNews.js";
import { hfPapersSource } from "./sources/hfPapers.js";
import { pageWatchSource } from "./sources/pageWatch.js";
import { rssSource } from "./sources/rss.js";
import type { Source } from "./sources/source.js";

export const STATE_PATH = "data/state.json";
export const DRY_RUN_DIR = "out/dry";

/**
 * Hand-off files between "newsletter:prepare", Claude Code and "newsletter:send".
 * Dry runs use their own folder so a test run can never overwrite the real day's files.
 */
export function handoffPaths(dryRun: boolean) {
  const dir = dryRun ? "out/dry" : "out";
  return {
    dir,
    pending: `${dir}/pending.json`,
    prompt: `${dir}/prompt.md`,
    draft: `${dir}/draft.json`,
  };
}

/** Add or remove sources here. Each one is independent: if one breaks, the rest still run. */
export function buildSources(env: NodeJS.ProcessEnv): Source[] {
  return [
    // Official news
    rssSource({ name: "OpenAI", url: "https://openai.com/news/rss.xml", category: "news" }),
    rssSource({ name: "Google AI", url: "https://blog.google/technology/ai/rss/", category: "news" }),
    rssSource({ name: "Google DeepMind", url: "https://deepmind.google/blog/rss.xml", category: "news" }),
    rssSource({ name: "Hugging Face Blog", url: "https://huggingface.co/blog/feed.xml", category: "news" }),
    anthropicNewsSource(),

    // App release notes (no feeds: page diff)
    pageWatchSource({ name: "Claude", url: "https://support.claude.com/en/articles/12138966-release-notes" }),
    pageWatchSource({ name: "Gemini", url: "https://gemini.google/release-notes/" }),

    // Community, open source and research
    hackerNewsSource({ minPoints: 100 }),
    githubReposSource({ topics: ["llm", "ai-agents", "mcp", "generative-ai"], token: env.GITHUB_TOKEN || undefined }),
    hfPapersSource(),
  ];
}
