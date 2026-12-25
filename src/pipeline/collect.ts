import { canonicalId, type RawItem } from "../domain/types.js";
import type { Source, SourceContext } from "../sources/source.js";

export interface CollectResult {
  items: RawItem[];
  failures: { source: string; error: string }[];
}

/** Runs every source in parallel. A failing source is reported, never fatal. */
export async function collectAll(sources: Source[], ctx: SourceContext): Promise<CollectResult> {
  const results = await Promise.allSettled(sources.map((source) => source.collect(ctx)));
  const seen = new Set<string>();
  const items: RawItem[] = [];
  const failures: CollectResult["failures"] = [];

  results.forEach((result, index) => {
    if (result.status === "rejected") {
      const error = result.reason instanceof Error ? result.reason.message : String(result.reason);
      failures.push({ source: sources[index]?.name ?? "unknown", error });
      return;
    }
    for (const item of result.value) {
      // Links end up in the email as-is: only plain web links are allowed.
      const key = canonicalId(item.id);
      if (seen.has(key) || !isWebUrl(item.url)) continue;
      seen.add(key);
      items.push(item);
    }
  });

  return { items, failures };
}

function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}
