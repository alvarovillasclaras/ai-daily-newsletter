import { createElement } from "react";
import { render } from "react-email";
import type { Digest } from "../domain/types.js";
import { formatDate, issueSummary, Newsletter, SECTION_TITLES } from "./Newsletter.js";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export async function renderNewsletter(digest: Digest): Promise<RenderedEmail> {
  const headline = digest.sections.find((section) => section.stories.length > 0)?.stories[0]?.title;
  // Collapse whitespace: a newline in a header would break the email.
  const subject = `IA Diaria · ${formatDate(digest.date)}${headline ? ` — ${headline}` : ""}`.replace(/\s+/g, " ").trim();
  const html = await render(createElement(Newsletter, { digest }));
  return { subject, html, text: toPlainText(digest) };
}

/** Plain-text alternative: improves deliverability and works in any mail client. */
function toPlainText(digest: Digest): string {
  const blocks = [`IA Diaria · ${formatDate(digest.date)}`, issueSummary(digest), digest.intro];
  for (const section of digest.sections) {
    if (section.stories.length === 0) continue;
    blocks.push(`== ${SECTION_TITLES[section.key]} ==`);
    for (const story of section.stories) {
      blocks.push(`${story.title}\n${story.summary}\nPor qué importa: ${story.whyItMatters}\n${story.url}`);
    }
  }
  return blocks.join("\n\n");
}
