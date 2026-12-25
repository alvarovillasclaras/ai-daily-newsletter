import { anthropicNewsSource } from "./sources/anthropicNews.js";
import { githubReposSource } from "./sources/githubRepos.js";
import { hackerNewsSource } from "./sources/hackerNews.js";
import { hfPapersSource } from "./sources/hfPapers.js";
import { pageWatchSource } from "./sources/pageWatch.js";
import { rssSource } from "./sources/rss.js";
import type { Source } from "./sources/source.js";

export const STATE_PATH = "data/state.json";
/** One JSON file per sent issue. Git-ignored with the rest of data/. */
export const ARCHIVE_DIR = "data/archive";
/** Failure streaks and alerts already sent. */
export const HEALTH_PATH = "data/health.json";
/** One recipient per line. Git-ignored: it holds personal addresses, but no secrets. */
export const RECIPIENTS_PATH = "recipients.txt";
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

    // Tech media (AI sections only)
    rssSource({ name: "TechCrunch", url: "https://techcrunch.com/category/artificial-intelligence/feed/", category: "news" }),
    rssSource({ name: "The Verge", url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", category: "news" }),
    rssSource({ name: "Ars Technica", url: "https://arstechnica.com/ai/feed/", category: "news" }),
    rssSource({ name: "MIT Technology Review", url: "https://www.technologyreview.com/topic/artificial-intelligence/feed", category: "news" }),
    rssSource({ name: "Wired", url: "https://www.wired.com/feed/tag/ai/latest/rss", category: "news" }),

    // Spanish tech media (AI sections only)
    rssSource({ name: "Xataka", url: "https://www.xataka.com/tag/inteligencia-artificial/rss2.xml", category: "news" }),
    rssSource({ name: "Genbeta", url: "https://www.genbeta.com/tag/inteligencia-artificial/rss2.xml", category: "news" }),
    rssSource({ name: "WWWhat's new", url: "https://wwwhatsnew.com/category/inteligencia-artificial/feed/", category: "news" }),

    // Expert blogs
    rssSource({ name: "Simon Willison", url: "https://simonwillison.net/atom/everything/", category: "community" }),
    rssSource({ name: "Latent Space", url: "https://www.latent.space/feed", category: "community" }),

    // App release notes (no feeds: page diff)
    pageWatchSource({ name: "Claude", url: "https://support.claude.com/en/articles/12138966-release-notes" }),
    // English edition: the localized one is served by IP and lags behind it.
    pageWatchSource({ name: "Gemini", url: "https://gemini.google/release-notes/?hl=en" }),

    // Community, open source and research
    hackerNewsSource({ minPoints: 100 }),
    githubReposSource({ topics: ["llm", "ai-agents", "mcp", "generative-ai"], token: env.GITHUB_TOKEN || undefined }),
    hfPapersSource(),
  ];
}
