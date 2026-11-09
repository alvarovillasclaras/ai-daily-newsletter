import type { Http, SourceContext } from "../src/sources/source.js";
import { StateStore } from "../src/state/stateStore.js";

/** Fake HTTP client that serves canned responses by exact URL or URL prefix. */
export function fakeHttp(routes: Record<string, unknown>): Http & { calls: string[] } {
  const calls: string[] = [];
  const lookup = (url: string): unknown => {
    calls.push(url);
    if (url in routes) return routes[url];
    const prefix = Object.keys(routes).find((key) => url.startsWith(key));
    if (prefix) return routes[prefix];
    throw new Error(`No fake route for ${url}`);
  };
  return {
    calls,
    async text(url) {
      return String(lookup(url));
    },
    async json<T>(url: string) {
      return lookup(url) as T;
    },
  };
}

export function fakeContext(http: Http, now = new Date("2026-11-08T06:00:00Z"), state = StateStore.empty()): SourceContext {
  return { now, http, snapshots: state, isSeen: (id) => state.isSeen(id) };
}
