import { z } from "zod";
import { SECTION_KEYS, type Digest, type RawItem, type SectionKey, type Story } from "../domain/types.js";

const StoryDraftSchema = z.object({
  itemId: z.string().describe("Id of the source item, e.g. i3"),
  title: z.string().describe("Headline in Spanish"),
  summary: z.string().describe("2-3 sentence summary in Spanish"),
  whyItMatters: z.string().describe("One sentence in Spanish on why it matters"),
});

export const DigestDraftSchema = z.object({
  intro: z.string().describe("One or two sentences in Spanish introducing today's issue"),
  top: z.array(StoryDraftSchema),
  news: z.array(StoryDraftSchema),
  apps: z.array(StoryDraftSchema),
  repos: z.array(StoryDraftSchema),
  research: z.array(StoryDraftSchema),
});

export type DigestDraft = z.infer<typeof DigestDraftSchema>;

export interface Prompt {
  system: string;
  user: string;
}

/** Port: anything that turns a prompt into a structured draft (Claude in production, a stub in tests). */
export type DraftGenerator = (prompt: Prompt) => Promise<DigestDraft>;

export const SECTION_LIMITS: Record<SectionKey, number> = { top: 3, news: 5, apps: 4, repos: 2, research: 2 };

/** Cap for the whole issue. Lower than the sum of the section limits, so the editor decides where to spend it. */
export const MAX_STORIES = 12;

const SNIPPET_CHARS = 600;

const SYSTEM_PROMPT = `You are the editor of "IA Diaria", a daily newsletter about artificial intelligence for Spanish-speaking professionals.

You receive a list of candidate items collected automatically from official AI lab blogs, app release notes, tech media (English and Spanish), expert blogs, Hacker News, GitHub and Hugging Face. Your job is to pick what is genuinely relevant and write it up.

Selection:
- Only AI-related content. Discard anything else (many Hacker News items are not about AI).
- Prioritize: new models and major product launches; new features in Claude, ChatGPT and Gemini; useful open-source tools; influential research.
- Merge duplicates: one story per event, however many outlets cover it. Pick the primary source (the company's own announcement or release notes) over tech media coverage, and media coverage over commentary. Use a media item only when it adds facts the primary source lacks or there is no primary source.
- Skip events already covered in recent issues (listed before the candidates), even when the item comes from another outlet or language. Include such an event again only when the item reports substantial new facts (a wider release, prices, results), and write it as an update.
- Repositories and papers: include at most one clone or alternative of the same product (for example, open-source versions of a newly launched app), and none if a recent issue already included one.
- Include at most ${MAX_STORIES} stories in the whole issue, counting every section. It is a ceiling, not a target: on a quiet day send fewer. Stories beyond it are dropped from the last sections, so choose yourself what to leave out.
- Skip minor or promotional items. Fewer, better stories beat a long list. It is fine to leave a section empty.
- Release-notes items contain only the lines that changed on the page since yesterday; summarize the actual new features.

Sections (each item id may appear in only one section):
- top: up to ${SECTION_LIMITS.top} most important stories of the day, from any category.
- news: up to ${SECTION_LIMITS.news} other relevant news (companies, models, policy, industry).
- apps: up to ${SECTION_LIMITS.apps} new features in AI apps (Claude, ChatGPT, Gemini, etc.).
- repos: up to ${SECTION_LIMITS.repos} GitHub repositories worth a look.
- research: up to ${SECTION_LIMITS.research} papers.

Writing:
- Write everything in Spanish from Spain, clear and neutral, no hype, no emojis.
- Write directly in Spanish from the source; do not translate word by word.
- Keep established technical terms in English: LLM, prompt, fine-tuning, agent, embedding, benchmark, open source, token, RAG, MCP, framework. Keep product and model names unchanged.
- title: a short informative headline. summary: 2-3 sentences with the concrete facts (what, who, and key figures such as benchmark results, prices, sizes or dates). whyItMatters: one sentence on the practical impact.
- Do not mention popularity metrics (GitHub stars, Hacker News points or comments, upvotes) in any text. The "popularity" value on some items only helps you choose; readers do not need it.
- Never invent facts that are not in the item. If an item is too vague to summarize, skip it.
- Reference items only by their exact id (i1, i2, ...).`;

/** A headline from a past issue, shown so the editor does not repeat the same event on another day. */
export interface RecentHeadline {
  date: string;
  title: string;
}

/** Builds the prompt. Items get short ids so Claude never has to copy URLs (and cannot invent them). */
export function buildPrompt(items: RawItem[], now: Date, recent: RecentHeadline[] = []): Prompt {
  const lines = items.map((item, index) => {
    const popularity = item.score === undefined ? "" : ` · popularity ${item.score}`;
    const parts = [`[i${index + 1}] (${item.category} · ${item.source}${popularity}) ${item.title}`];
    if (item.snippet) {
      const snippet = item.snippet.length > SNIPPET_CHARS ? `${item.snippet.slice(0, SNIPPET_CHARS)}…` : item.snippet;
      parts.push(snippet);
    }
    return parts.join("\n");
  });
  const covered = recent.length === 0
    ? ""
    : `Already covered in recent issues:\n${recent.map((headline) => `- ${headline.date}: ${headline.title}`).join("\n")}\n\n`;
  return {
    system: SYSTEM_PROMPT,
    user: `Date: ${now.toISOString().slice(0, 10)}\n\n${covered}Candidate items:\n\n${lines.join("\n\n")}`,
  };
}

/** Asks the generator for a draft and maps it back to real items, enforcing ids, uniqueness and limits (per section and for the whole issue). */
export async function buildDigest(items: RawItem[], now: Date, generate: DraftGenerator): Promise<Digest> {
  const draft = await generate(buildPrompt(items, now));
  const byId = new Map(items.map((item, index) => [`i${index + 1}`, item]));
  const used = new Set<string>();

  const sections = SECTION_KEYS.map((key) => {
    const stories: Story[] = [];
    for (const entry of draft[key]) {
      const item = byId.get(entry.itemId.trim());
      if (!item || used.has(item.id) || stories.length >= SECTION_LIMITS[key] || used.size >= MAX_STORIES) continue;
      used.add(item.id);
      stories.push({
        title: entry.title,
        summary: entry.summary,
        whyItMatters: entry.whyItMatters,
        url: item.url,
        source: item.source,
      });
    }
    return { key, stories };
  });

  return { date: now, intro: draft.intro, sections };
}
