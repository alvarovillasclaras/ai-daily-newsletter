import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Digest } from "../../src/domain/types.js";
import { renderNewsletter } from "../../src/email/render.js";

const digest: Digest = {
  date: new Date("2026-11-08T06:00:00Z"),
  intro: "Día movido en IA.",
  sections: [
    {
      key: "top",
      stories: [{ title: "Nuevo modelo <rápido>", summary: "Más rápido.", whyItMatters: "Baja costes.", url: "https://a.com/x", source: "OpenAI" }],
    },
    { key: "news", stories: [] },
    {
      key: "repos",
      stories: [{ title: "a/repo", summary: "Un repo.", whyItMatters: "Útil.", url: "https://github.com/a/repo", source: "GitHub" }],
    },
  ],
};

describe("renderNewsletter", () => {
  it("renders subject, html and plain text in Spanish", async () => {
    const email = await renderNewsletter(digest);

    expect(email.subject).toBe("IA Diaria · 8 nov 2026 — Nuevo modelo <rápido>");
    expect(email.html).toContain("Lo más importante");
    expect(email.html).toContain("Repositorios de GitHub");
    expect(email.html).toContain("https://github.com/a/repo");
    expect(email.html).toContain("Nuevo modelo &lt;rápido&gt;");
    expect(email.html).not.toContain("Noticias</");
    expect(email.text).toContain("Nuevo modelo <rápido>");
    expect(email.text).toContain("https://a.com/x");
  });

  it("declares a mobile viewport so phones do not render it at desktop width", async () => {
    const email = await renderNewsletter(digest);
    expect(email.html).toMatch(/<meta[^>]+name="viewport"[^>]+width=device-width/);
  });

  it("names each story's source above its title, and the title links to it", async () => {
    const email = await renderNewsletter(digest);
    expect(email.html).toMatch(/data-source="true"[^>]*>GitHub<[\s\S]*?href="https:\/\/github\.com\/a\/repo"[^>]*>a\/repo</);
    expect(email.html).toMatch(/data-source="true"[^>]*>OpenAI<[\s\S]*?href="https:\/\/a\.com\/x"[^>]*>Nuevo modelo &lt;rápido&gt;</);
    expect(email.html).not.toContain("Leer en");
    expect(email.html).not.toContain("Fuente:");
  });

  it("sets section titles in sentence case, not tracked uppercase", async () => {
    const email = await renderNewsletter(digest);
    expect(email.html).not.toMatch(/text-transform:\s*uppercase/);
  });

  it("opens with a summary of the issue: story count and reading time", async () => {
    const email = await renderNewsletter(digest);
    expect(email.html).toContain("2 noticias · 1 min de lectura");
    expect(email.text).toContain("2 noticias · 1 min de lectura");

    const single: Digest = { ...digest, sections: [digest.sections[0]!] };
    expect((await renderNewsletter(single)).html).toContain("1 noticia · 1 min de lectura");
  });

  it("highlights the top stories differently from the rest", async () => {
    const email = await renderNewsletter(digest);
    const featured = email.html.match(/data-featured="true"/g) ?? [];
    expect(featured).toHaveLength(1);
  });

  it("shows the version that generated the issue in the footer, in html and plain text", async () => {
    const email = await renderNewsletter(digest, { version: "9.8.7" });
    expect(email.html).toContain("IA Diaria v9.8.7");
    expect(email.text).toContain("IA Diaria v9.8.7");
  });

  it("uses the package.json version by default, which is the deployed release tag", async () => {
    const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
    const email = await renderNewsletter(digest);
    expect(email.html).toContain(`IA Diaria v${version}`);
  });

  it("keeps the subject on a single line", async () => {
    const multiline: Digest = {
      ...digest,
      sections: [{ key: "top", stories: [{ ...digest.sections[0]!.stories[0]!, title: "Línea uno\nLínea  dos" }] }],
    };
    const email = await renderNewsletter(multiline);
    expect(email.subject).toBe("IA Diaria · 8 nov 2026 — Línea uno Línea dos");
  });
});
