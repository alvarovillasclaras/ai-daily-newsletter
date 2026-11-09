import { describe, expect, it } from "vitest";
import { buildSources } from "../src/config.js";
import { SEEN_RETENTION_DAYS } from "../src/pipeline/publish.js";
import { NEWS_MAX_AGE_HOURS } from "../src/sources/source.js";

describe("news window and seen-id retention", () => {
  it("remembers sent items longer than any source can still collect them, so nothing is resent", () => {
    expect(NEWS_MAX_AGE_HOURS).toBeLessThan(SEEN_RETENTION_DAYS * 24);
  });
});

describe("buildSources", () => {
  it("includes AI sections of tech media and expert blogs", () => {
    const names = buildSources({}).map((source) => source.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "TechCrunch",
        "The Verge",
        "Ars Technica",
        "MIT Technology Review",
        "Wired",
        "Simon Willison",
        "Latent Space",
      ]),
    );
  });

  it("includes AI sections of Spanish tech media", () => {
    const names = buildSources({}).map((source) => source.name);
    expect(names).toEqual(expect.arrayContaining(["Xataka", "Genbeta", "WWWhat's new"]));
  });

  it("gives every source a unique name", () => {
    const names = buildSources({}).map((source) => source.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
