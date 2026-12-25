/** The draft written by the agent is missing or wrong: the agent can fix the file and retry. */
export class DraftError extends Error {
  override name = "DraftError";
}
