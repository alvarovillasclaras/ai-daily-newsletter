/**
 * Recipients are configuration, not secrets: they live in `recipients.txt` (git-ignored, one
 * address per line) so they can be edited without opening `.env`, which only holds credentials.
 * `NEWSLETTER_RECIPIENTS` in the environment is still accepted as a fallback.
 */

type Env = Record<string, string | undefined>;

export interface ResolvedRecipients {
  recipients: string[];
  source: "file" | "env";
}

const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

function validated(entries: { address: string; where: string }[]): string[] {
  const seen = new Set<string>();
  const recipients: string[] = [];
  for (const { address, where } of entries) {
    if (!EMAIL.test(address)) throw new Error(`Invalid recipient at ${where}: "${address}"`);
    const key = address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    recipients.push(address);
  }
  return recipients;
}

/** One address per line; blank lines and lines starting with `#` are ignored. */
export function parseRecipientsFile(text: string): string[] {
  const entries = text
    .split(/\r?\n/)
    .map((line, index) => ({ address: line.trim(), where: `recipients file line ${index + 1}` }))
    .filter(({ address }) => address.length > 0 && !address.startsWith("#"));
  const recipients = validated(entries);
  if (recipients.length === 0) throw new Error("The recipients file has no addresses");
  return recipients;
}

/**
 * Log line for every real run: makes it visible when production silently falls back to the env list
 * (e.g. recipients.txt created in the wrong folder or saved as .rtf). Counts only, no addresses.
 */
export function describeRecipients({ recipients, source }: ResolvedRecipients): string {
  return source === "file"
    ? `Recipients: ${recipients.length} from recipients.txt`
    : `Recipients: ${recipients.length} from NEWSLETTER_RECIPIENTS (no recipients.txt found)`;
}

export function resolveRecipients({ fileText, env }: { fileText: string | undefined; env: Env }): ResolvedRecipients {
  if (fileText !== undefined) return { recipients: parseRecipientsFile(fileText), source: "file" };

  const fromEnv = env.NEWSLETTER_RECIPIENTS?.trim();
  if (fromEnv) {
    const entries = fromEnv
      .split(",")
      .map((address) => ({ address: address.trim(), where: "NEWSLETTER_RECIPIENTS" }))
      .filter(({ address }) => address.length > 0);
    const recipients = validated(entries);
    if (recipients.length > 0) return { recipients, source: "env" };
  }

  throw new Error(
    "No recipients configured: create recipients.txt (one address per line) or set NEWSLETTER_RECIPIENTS (see README, \"Setup\")",
  );
}
