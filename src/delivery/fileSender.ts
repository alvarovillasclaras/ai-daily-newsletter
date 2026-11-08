import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Sender } from "./sender.js";

/** Dry-run adapter: writes the email to disk instead of sending it. */
export function createFileSender(dir: string, log: (message: string) => void = console.log): Sender {
  return {
    async send({ subject, html, text }) {
      await mkdir(dir, { recursive: true });
      const htmlPath = join(dir, "newsletter.html");
      await writeFile(htmlPath, html, "utf8");
      await writeFile(join(dir, "newsletter.txt"), `${subject}\n\n${text}`, "utf8");
      log(`Dry run: email written to ${htmlPath}`);
    },
  };
}
