import { z } from "zod";
import { DraftError } from "./draftError.js";
import { DigestDraftSchema, type DigestDraft, type Prompt } from "./digest.js";

/**
 * Validates a draft written by an agent (Claude Code) to a file.
 * The error message lists every broken field so the agent can fix the file and retry.
 */
export function parseDraft(raw: unknown): DigestDraft {
  const result = DigestDraftSchema.safeParse(raw);
  if (!result.success) {
    throw new DraftError(`The draft does not match the expected format:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** Instructions for an agent that writes the draft as a JSON file instead of answering through the API. */
export function buildAgentInstructions(prompt: Prompt, draftPath: string): string {
  const schema = JSON.stringify(z.toJSONSchema(DigestDraftSchema), null, 2);
  return `# Task

${prompt.system}

# Output

Write a single JSON object to \`${draftPath}\`, overwriting it if it exists. No Markdown, no comments, nothing else in the file.
It must match this JSON Schema:

\`\`\`json
${schema}
\`\`\`

Work only with the items below: do not search the web and do not add items that are not listed.

# Items

${prompt.user}
`;
}
