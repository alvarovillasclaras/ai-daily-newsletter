import { createElement } from "react";
import { render } from "react-email";
import type { Digest } from "../domain/types.js";
import { APP_VERSION } from "../version.js";
import { footerLine, formatDate, issueSummary, Newsletter, SECTION_TITLES } from "./Newsletter.js";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface RenderOptions {
  /** Release shown in the footer, so each issue tells which version produced it. */
  version?: string;
}

export async function renderNewsletter(digest: Digest, { version = APP_VERSION }: RenderOptions = {}): Promise<RenderedEmail> {
  const headline = digest.sections.find((section) => section.stories.length > 0)?.stories[0]?.title;
  // Collapse whitespace: a newline in a header would break the email.
  const subject = `IA Diaria · ${formatDate(digest.date)}${headline ? ` — ${headline}` : ""}`.replace(/\s+/g, " ").trim();
  const html = await render(createElement(Newsletter, { digest, version }));
  return { subject, html, text: toPlainText(digest, version) };
}

/** Plain-text alternative: improves deliverability and works in any mail client. */
function toPlainText(digest: Digest, version: string): string {
  const blocks = [`IA Diaria · ${formatDate(digest.date)}`, issueSummary(digest), digest.intro];
  for (const section of digest.sections) {
    if (section.stories.length === 0) continue;
    blocks.push(`== ${SECTION_TITLES[section.key]} ==`);
    for (const story of section.stories) {
      blocks.push(`${story.title}\n${story.summary}\nPor qué importa: ${story.whyItMatters}\n${story.url}`);
    }
  }
  blocks.push(footerLine(version));
  return blocks.join("\n\n");
}
