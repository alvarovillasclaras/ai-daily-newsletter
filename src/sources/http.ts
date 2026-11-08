import type { Http } from "./source.js";

const USER_AGENT = "ai-daily-newsletter/0.1 (+https://github.com)";
const TIMEOUT_MS = 20_000;

/** Real HTTP adapter on top of the global fetch. */
export function createHttp(fetchImpl: typeof fetch = fetch): Http {
  async function request(url: string, headers: Record<string, string> = {}): Promise<Response> {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT, ...headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`GET ${url} failed with HTTP ${response.status}`);
    }
    return response;
  }

  return {
    async text(url, headers) {
      return (await request(url, headers)).text();
    },
    async json<T>(url: string, headers?: Record<string, string>) {
      return (await request(url, headers)).json() as Promise<T>;
    },
  };
}
