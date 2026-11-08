# IA Diaria

Daily AI newsletter in Spanish. Every morning it collects news, app release notes, trending GitHub repos and papers, asks Claude to select and summarize them in Spanish, and emails the result.

## How it works

```
Sources ──► Collect ──► Skip already sent ──► Claude (select + summarize in Spanish) ──► React Email ──► Resend
  (RSS, APIs, page diffs)          data/state.json                                                      (Sender port)
```

| Layer | Folder | Notes |
|---|---|---|
| Sources | `src/sources/` | One module per source type. Each implements `Source`; a failing source never breaks the run. |
| Pipeline | `src/pipeline/` | `runNewsletter` orchestrates the steps. Items are marked as sent only after a successful send. |
| AI | `src/ai/` | `digest.ts` builds the prompt and validates the output. Items get short ids (`i1`, `i2`…) so Claude never writes URLs. |
| Email | `src/email/` | React Email template (HTML + plain text). |
| Delivery | `src/delivery/` | `Sender` port with Resend and file (dry-run) adapters. |

### Sources

| Section | Source | Method |
|---|---|---|
| News | OpenAI, Google AI, Google DeepMind, Hugging Face blog | RSS |
| News | Anthropic | Sitemap (`lastmod`) + Open Graph tags (no RSS available) |
| Apps | Claude and Gemini release notes | Page diff: only lines that did not exist on the previous run |
| Community | Hacker News | Algolia API, top stories of the last 24 h (Claude filters non-AI) |
| Repos | GitHub | Search API: repos created in the last 7 days in AI topics, sorted by stars |
| Research | Hugging Face Daily Papers | Public API |

ChatGPT release notes are not included: `help.openai.com` blocks automated requests (HTTP 403). OpenAI product news still arrives through its RSS feed.

To add a source, implement `Source` in `src/sources/` and register it in `src/config.ts`.

## Setup

Requirements: Node 22+, pnpm.

```bash
pnpm install
pnpm test
```

Create a `.env` file in the project root:

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key |
| `RESEND_API_KEY` | Resend API key |
| `NEWSLETTER_FROM` | Sender, e.g. `IA Diaria <newsletter@your-domain.com>` |
| `NEWSLETTER_RECIPIENTS` | Comma-separated recipients |
| `GITHUB_TOKEN` | Optional, raises the GitHub Search API rate limit |

> Resend: to send to other people you need a domain verified in Resend. The test sender `onboarding@resend.dev` only delivers to your own account email.

### Run locally

```bash
pnpm dry-run   # generates out/newsletter.html without sending or saving state
pnpm start     # sends the email and updates data/state.json
```

The first real run only records a baseline for the release-notes pages; changes appear from the second run on.

### Daily schedule (GitHub Actions)

`.github/workflows/daily-newsletter.yml` runs every day at 06:00 UTC and commits `data/state.json` back to the repo so the next run knows what was already sent.

1. Push the project to a GitHub repository.
2. Add the secrets `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `NEWSLETTER_FROM` and `NEWSLETTER_RECIPIENTS` under **Settings → Secrets and variables → Actions**.
3. Run the workflow manually once with **dry_run** enabled and download the `newsletter-preview` artifact.

## Scaling

Generation and delivery are decoupled through the `Sender` port. When the audience grows, add an adapter for a newsletter platform (Buttondown, Beehiiv…) that handles subscriptions, unsubscribe links and GDPR, and switch it in `src/main.ts`. Nothing else changes.

## Cost

One Claude request per day (`claude-opus-5-5`, effort `medium`, roughly 10–20k input tokens). Server-side fallback is enabled, so if the model declines a request for policy reasons the API retries on a fallback model.
