import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { RECIPIENTS_PATH } from "../config.js";
import { describeRecipients, resolveRecipients } from "../delivery/recipients.js";

export function loadDotEnv(): void {
  if (existsSync(".env")) process.loadEnvFile(".env");
}

/**
 * Recipients from `recipients.txt` when it exists, otherwise from `NEWSLETTER_RECIPIENTS`.
 * Paths are relative to the working directory, which is the project root under `pnpm`.
 */
export function readRecipients(log: (message: string) => void): string[] {
  const fileText = existsSync(RECIPIENTS_PATH) ? readFileSync(RECIPIENTS_PATH, "utf8") : undefined;
  const resolved = resolveRecipients({ fileText, env: process.env });
  log(describeRecipients(resolved));
  return resolved.recipients;
}

export const isDryRun = (): boolean => process.argv.includes("--dry-run");

/** Progress goes to stderr so stdout carries only the final status line. */
export const log = (message: string): void => console.error(`[newsletter] ${message}`);

export async function writeText(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, "utf8");
}

export async function readJsonFile(path: string, missingHint: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Error(`${path} not found. ${missingHint}`);
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${(error as Error).message}`);
  }
}

/** `onFailure` runs before the status line, which must stay the last line of output. It must not throw. */
export function runCli(main: () => Promise<void>, onFailure?: (error: unknown) => Promise<void>): void {
  main().catch(async (error: unknown) => {
    await onFailure?.(error);
    console.error(`[newsletter] FAILED: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
