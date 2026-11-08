import { describe, expect, it } from "vitest";
import { hfPapersSource } from "../../src/sources/hfPapers.js";
import { fakeContext, fakeHttp } from "../helpers.js";

const entry = (id: string, upvotes: number) => ({
  publishedAt: "2026-11-07T10:00:00.000Z",
  paper: { id, title: `Paper ${id}`, summary: `Summary of ${id}`, upvotes },
});

describe("hfPapersSource", () => {
  it("returns the most upvoted daily papers", async () => {
    const http = fakeHttp({
      "https://huggingface.co/api/daily_papers": [entry("1", 5), entry("2", 40), entry("3", 12)],
    });
    const items = await hfPapersSource({ limit: 2 }).collect(fakeContext(http));

    expect(items.map((item) => item.url)).toEqual([
      "https://huggingface.co/papers/2",
      "https://huggingface.co/papers/3",
    ]);
    expect(items[0]).toMatchObject({ category: "research", title: "Paper 2", score: 40, snippet: "Summary of 2" });
  });

  it("returns a pool large enough that already-sent papers do not hide new ones", async () => {
    const papers = Array.from({ length: 25 }, (_, i) => entry(String(i), i));
    const http = fakeHttp({ "https://huggingface.co/api/daily_papers": papers });
    const items = await hfPapersSource().collect(fakeContext(http));
    expect(items).toHaveLength(20);
  });
});
