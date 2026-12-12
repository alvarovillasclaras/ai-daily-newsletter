import { readFileSync } from "node:fs";

/**
 * The running release. `npm version` bumps package.json and creates the matching tag,
 * and production checks out that tag, so this is the deployed version.
 */
export const APP_VERSION: string = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }
).version;
