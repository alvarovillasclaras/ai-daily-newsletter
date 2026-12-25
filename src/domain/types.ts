/** Where a raw item comes from conceptually; used as a hint for Claude when grouping. */
export type Category = "news" | "apps" | "repos" | "research" | "community";

/** A candidate piece of content collected from a source, before any AI processing. */
export interface RawItem {
  /** Stable identifier used for deduplication across days (usually the canonical URL). */
  id: string;
  source: string;
  category: Category;
  title: string;
  url: string;
  publishedAt?: Date;
  snippet?: string;
  /** Popularity signal (stars, points, upvotes) when the source provides one. */
  score?: number;
}

/**
 * Key used to compare item ids: the same page is often linked with and without a trailing slash
 * (a sitemap and a feed of the same site), and both must count as one item.
 */
export function canonicalId(id: string): string {
  return id.endsWith("/") ? id.slice(0, -1) : id;
}

export type SectionKey = "top" | "news" | "apps" | "repos" | "research";

export const SECTION_KEYS: readonly SectionKey[] = ["top", "news", "apps", "repos", "research"];

/** A story already summarized and translated, ready to render. */
export interface Story {
  title: string;
  summary: string;
  whyItMatters: string;
  url: string;
  source: string;
}

export interface DigestSection {
  key: SectionKey;
  stories: Story[];
}

export interface Digest {
  date: Date;
  intro: string;
  sections: DigestSection[];
}
