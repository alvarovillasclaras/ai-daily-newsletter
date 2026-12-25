import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Category, SectionKey, Story } from "../domain/types.js";

/** What was sent on a day and what it was chosen from. Never holds recipients. */
export interface IssueRecord {
  /** ISO timestamp of the run. */
  date: string;
  intro: string;
  sections: Partial<Record<SectionKey, Story[]>>;
  /** Every item offered to the editor, so discarded news can be reviewed later. */
  candidates: { source: string; category: Category; title: string; url: string }[];
}

const MAX_ISSUES_PER_DAY = 100;

/**
 * Saves the issue as `<dir>/YYYY-MM-DD.json` (`-2`, `-3`... for more issues on the same day).
 * Never throws: it runs after the email was sent, when a failure must not look like a failed send.
 */
export async function archiveIssue(dir: string, issue: IssueRecord, log: (message: string) => void): Promise<void> {
  const day = issue.date.slice(0, 10);
  const content = `${JSON.stringify(issue, null, 2)}\n`;
  try {
    await mkdir(dir, { recursive: true });
    for (let n = 1; n <= MAX_ISSUES_PER_DAY; n++) {
      const path = join(dir, n === 1 ? `${day}.json` : `${day}-${n}.json`);
      try {
        await writeFile(path, content, { encoding: "utf8", flag: "wx" });
        log(`Archived the issue in ${path}`);
        return;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    throw new Error(`too many issues for ${day}`);
  } catch (error) {
    log(`Could not archive the issue (the email was sent): ${error instanceof Error ? error.message : String(error)}`);
  }
}
