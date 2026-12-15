import { Body, Container, Head, Heading, Hr, Html, Link, Preview, Section, Text } from "react-email";
import type { Digest, SectionKey, Story } from "../domain/types.js";

// Newsletter copy is in Spanish by product requirement.
export const SECTION_TITLES: Record<SectionKey, string> = {
  top: "Lo más importante",
  news: "Noticias",
  apps: "Novedades en Claude, ChatGPT, Gemini y más",
  repos: "Repositorios de GitHub",
  research: "Papers",
};

const WORDS_PER_MINUTE = 200;

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" })
    .format(date)
    .replace(".", "");
}

/** "16 noticias · 5 min de lectura": lets the reader decide in a glance whether to read now. */
export function issueSummary(digest: Digest): string {
  const stories = digest.sections.flatMap((section) => section.stories);
  const text = [digest.intro, ...stories.flatMap((story) => [story.title, story.summary, story.whyItMatters])].join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
  return `${stories.length} ${stories.length === 1 ? "noticia" : "noticias"} · ${minutes} min de lectura`;
}

/** Footer signature with the release that produced the issue. */
export function footerLine(version: string): string {
  return `IA Diaria v${version}`;
}

const colors = { text: "#1f2328", muted: "#59636e", accent: "#c2410c", border: "#e5e7eb", background: "#f6f7f9" };

// Every spacing and line height sits on a 4px grid. The accent appears only on the top stories,
// so it marks the one place to look first; everything else stays in neutral text roles.
// Weights stay at 400 and 600: system fonts in many mail clients have no 500 and fall back to 400.
const styles = {
  body: { backgroundColor: colors.background, fontFamily: "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" },
  container: { backgroundColor: "#ffffff", maxWidth: "640px", margin: "0 auto", padding: "32px 24px", borderRadius: "8px" },
  brand: { fontSize: "24px", lineHeight: "32px", fontWeight: 600, color: colors.text, margin: 0 },
  date: { fontSize: "14px", lineHeight: "20px", color: colors.muted, margin: "4px 0 0" },
  intro: { fontSize: "16px", lineHeight: "24px", color: colors.text, margin: "24px 0 0" },
  sectionTitle: { fontSize: "15px", lineHeight: "20px", fontWeight: 600, color: colors.text, margin: "40px 0 0" },
  // The source sits above the headline like an agency byline on a wire story.
  source: { fontSize: "13px", lineHeight: "16px", color: colors.muted, margin: "0 0 4px" },
  featuredSource: { color: colors.accent },
  storyTitle: { fontSize: "17px", lineHeight: "24px", fontWeight: 600, color: colors.text, textDecoration: "none" },
  featuredTitle: { fontSize: "20px", lineHeight: "28px" },
  summary: { fontSize: "15px", lineHeight: "24px", color: colors.text, margin: "4px 0 0" },
  why: { fontSize: "14px", lineHeight: "20px", color: colors.muted, margin: "8px 0 0" },
  whyLabel: { color: colors.text },
  footer: { fontSize: "12px", lineHeight: "16px", color: colors.muted, margin: "4px 0 0" },
};

function StoryBlock({ story, featured, last }: { story: Story; featured: boolean; last: boolean }) {
  const separator = last ? {} : { borderBottom: `1px solid ${colors.border}` };
  // Featured stories get an accent bar so the top of the issue stands out when skimming.
  const frame = featured
    ? { borderLeft: `3px solid ${colors.accent}`, padding: "4px 0 4px 16px", margin: "16px 0" }
    : { padding: "16px 0", ...separator };
  return (
    <Section style={frame} data-featured={featured ? "true" : undefined}>
      <Text style={{ ...styles.source, ...(featured ? styles.featuredSource : {}) }} data-source="true">
        {story.source}
      </Text>
      <Link href={story.url} style={{ ...styles.storyTitle, ...(featured ? styles.featuredTitle : {}) }}>
        {story.title}
      </Link>
      <Text style={styles.summary}>{story.summary}</Text>
      <Text style={styles.why}>
        <span style={styles.whyLabel}>Por qué importa:</span> {story.whyItMatters}
      </Text>
    </Section>
  );
}

export function Newsletter({ digest, version }: { digest: Digest; version: string }) {
  const visible = digest.sections.filter((section) => section.stories.length > 0);
  return (
    <Html lang="es">
      <Head>
        {/* Without it, mail clients that honor the viewport render the email at desktop width and shrink it. */}
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <Preview>{digest.intro}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Heading as="h1" style={styles.brand}>
            IA Diaria
          </Heading>
          <Text style={styles.date}>
            {`${formatDate(digest.date)} · ${issueSummary(digest)}`}
          </Text>
          <Text style={styles.intro}>{digest.intro}</Text>
          {visible.map((section) => (
            <Section key={section.key}>
              <Heading as="h2" style={styles.sectionTitle}>
                {SECTION_TITLES[section.key]}
              </Heading>
              {section.stories.map((story, index) => (
                <StoryBlock
                  key={story.url}
                  story={story}
                  featured={section.key === "top"}
                  last={index === section.stories.length - 1}
                />
              ))}
            </Section>
          ))}
          <Hr style={{ borderColor: colors.border, margin: "32px 0 12px" }} />
          {/* Footer lines stay paragraphs: the disclaimer keeps its periods. */}
          <Text style={styles.footer}>
            Resúmenes generados automáticamente con Claude a partir de las fuentes enlazadas. Comprueba los datos importantes en
            la fuente original.
          </Text>
          <Text style={styles.footer}>{footerLine(version)}</Text>
        </Container>
      </Body>
    </Html>
  );
}
