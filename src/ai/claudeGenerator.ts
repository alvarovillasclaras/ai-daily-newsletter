import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { DigestDraftSchema, type DraftGenerator } from "./digest.js";

export const DEFAULT_MODEL = "claude-opus-5-5";

interface ClaudeGeneratorOptions {
  client?: Anthropic;
  model?: string;
  effort?: "low" | "medium" | "high";
}

/** Claude adapter for the DraftGenerator port, using structured outputs validated with Zod. */
export function createClaudeGenerator({
  client = new Anthropic(),
  model = DEFAULT_MODEL,
  effort = "medium",
}: ClaudeGeneratorOptions = {}): DraftGenerator {
  return async ({ system, user }) => {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content: user }],
      output_config: { effort, format: betaZodOutputFormat(DigestDraftSchema) },
      // If the model declines for policy reasons, the API retries on a server-chosen fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });

    if (response.stop_reason === "refusal") {
      throw new Error(`Claude declined the request (${response.stop_details?.category ?? "no category"})`);
    }
    if (response.stop_reason === "max_tokens") {
      throw new Error("Claude hit max_tokens before finishing the digest");
    }
    if (!response.parsed_output) {
      throw new Error("Claude returned a response that does not match the digest schema");
    }
    return response.parsed_output;
  };
}
