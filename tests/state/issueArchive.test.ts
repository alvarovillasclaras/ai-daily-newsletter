import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { archiveIssue, type IssueRecord } from "../../src/state/issueArchive.js";

const issue: IssueRecord = {
  date: "2026-12-25T06:00:00.000Z",
  intro: "Hola",
  sections: { top: [{ title: "T", summary: "s", whyItMatters: "w", url: "https://x/a", source: "OpenAI" }] },
  candidates: [{ source: "OpenAI", category: "news", title: "A", url: "https://x/a" }],
};

describe("archiveIssue", () => {
  let root: string;
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "archive-")); });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("creates the folder and saves the issue under its date", async () => {
    const dir = join(root, "archive");
    await archiveIssue(dir, issue, () => {});
    expect(JSON.parse(await readFile(join(dir, "2026-12-25.json"), "utf8"))).toEqual(issue);
  });

  it("never overwrites another issue sent the same day", async () => {
    await archiveIssue(root, issue, () => {});
    await archiveIssue(root, { ...issue, intro: "Segunda" }, () => {});
    expect((await readdir(root)).sort()).toEqual(["2026-12-25-2.json", "2026-12-25.json"]);
    expect(JSON.parse(await readFile(join(root, "2026-12-25.json"), "utf8")).intro).toBe("Hola");
  });

  it("logs instead of failing, because the email has already been sent", async () => {
    await archiveIssue(root, issue, () => {});
    const logs: string[] = [];
    // A file where the folder should be makes every write fail.
    await archiveIssue(join(root, "2026-12-25.json"), issue, (message) => logs.push(message));
    expect(logs.join()).toMatch(/could not archive/i);
  });
});
