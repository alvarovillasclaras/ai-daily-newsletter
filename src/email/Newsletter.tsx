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

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" })
    .format(date)
    .replace(".", "");
}

const colors = { text: "#1f2328", muted: "#59636e", accent: "#c2410c", border: "#e5e7eb", background: "#f6f7f9" };

const styles = {
  body: { backgroundColor: colors.background, fontFamily: "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" },
  container: { backgroundColor: "#ffffff", maxWidth: "640px", margin: "0 auto", padding: "32px 28px", borderRadius: "8px" },
  brand: { fontSize: "26px", fontWeight: 700, color: colors.text, margin: 0 },
  date: { fontSize: "14px", color: colors.muted, margin: "4px 0 0" },
  intro: { fontSize: "16px", lineHeight: "24px", color: colors.text, margin: "20px 0 0" },
  sectionTitle: { fontSize: "13px", letterSpacing: "0.08em", textTransform: "uppercase" as const, color: colors.accent, margin: "28px 0 4px" },
  storyTitle: { fontSize: "17px", lineHeight: "24px", fontWeight: 600, color: colors.text, textDecoration: "none" },
  summary: { fontSize: "15px", lineHeight: "23px", color: colors.text, margin: "6px 0 0" },
  why: { fontSize: "14px", lineHeight: "21px", color: colors.muted, margin: "6px 0 0" },
  source: { fontSize: "12px", color: colors.muted, margin: "6px 0 0" },
  footer: { fontSize: "12px", color: colors.muted, margin: "8px 0 0" },
};

function StoryBlock({ story }: { story: Story }) {
  return (
    <Section style={{ padding: "14px 0", borderBottom: `1px solid ${colors.border}` }}>
      <Link href={story.url} style={styles.storyTitle}>
        {story.title}
      </Link>
      <Text style={styles.summary}>{story.summary}</Text>
      <Text style={styles.why}>
        <strong>Por qué importa:</strong> {story.whyItMatters}
      </Text>
      <Text style={styles.source}>Fuente: {story.source}</Text>
    </Section>
  );
}

export function Newsletter({ digest }: { digest: Digest }) {
  const visible = digest.sections.filter((section) => section.stories.length > 0);
  return (
    <Html lang="es">
      <Head />
      <Preview>{digest.intro}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Heading as="h1" style={styles.brand}>
            IA Diaria
          </Heading>
          <Text style={styles.date}>{formatDate(digest.date)}</Text>
          <Text style={styles.intro}>{digest.intro}</Text>
          {visible.map((section) => (
            <Section key={section.key}>
              <Heading as="h2" style={styles.sectionTitle}>
                {SECTION_TITLES[section.key]}
              </Heading>
              {section.stories.map((story) => (
                <StoryBlock key={story.url} story={story} />
              ))}
            </Section>
          ))}
          <Hr style={{ borderColor: colors.border, margin: "28px 0 12px" }} />
          <Text style={styles.footer}>
            Resúmenes generados automáticamente con Claude a partir de las fuentes enlazadas. Comprueba los datos importantes en
            la fuente original.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
