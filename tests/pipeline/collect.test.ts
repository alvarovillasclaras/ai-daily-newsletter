import { describe, expect, it } from "vitest";
import type { RawItem } from "../../src/domain/types.js";
import { collectAll } from "../../src/pipeline/collect.js";
import type { Source } from "../../src/sources/source.js";
import { fakeContext, fakeHttp } from "../helpers.js";

const item = (id: string): RawItem => ({ id, source: "s", category: "news", title: id, url: `https://x.com/${id}` });

const ok = (name: string, items: RawItem[]): Source => ({ name, collect: async () => items });
const broken = (name: string): Source => ({
  name,
  collect: async () => {
    throw new Error("boom");
  },
});

describe("collectAll", () => {
  it("merges items, dedupes by id and isolates failing sources", async () => {
    const result = await collectAll(
      [ok("a", [item("1"), item("2")]), broken("b"), ok("c", [item("2"), item("3")])],
      fakeContext(fakeHttp({})),
    );

    expect(result.items.map((i) => i.id)).toEqual(["1", "2", "3"]);
    expect(result.failures).toEqual([{ source: "b", error: "boom" }]);
  });

  it("treats ids that differ only by a trailing slash as the same item", async () => {
    const result = await collectAll(
      [ok("a", [item("post/")]), ok("b", [item("post")])],
      fakeContext(fakeHttp({})),
    );
    expect(result.items.map((i) => i.id)).toEqual(["post/"]);
  });

  it("drops items whose url is not http(s)", async () => {
    const unsafe: RawItem = { ...item("x"), url: "javascript:alert(1)" };
    const result = await collectAll([ok("a", [item("ok"), unsafe])], fakeContext(fakeHttp({})));
    expect(result.items.map((i) => i.id)).toEqual(["ok"]);
  });
});
