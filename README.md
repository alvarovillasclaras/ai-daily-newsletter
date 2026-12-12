# IA Diaria

Daily AI newsletter in Spanish. Every morning it collects news, app release notes, trending GitHub repos and papers, has Claude select and summarize them in Spanish, and emails the result.

## How it works

By default it runs as a **Claude Code scheduled task** on a Mac: Claude writes the summary using a Claude subscription, so no API key is needed. The code does everything deterministic; Claude only selects and writes.

```
07:00 scheduled task (Claude app)
  1. pnpm newsletter:prepare   collect sources, skip already-sent items  ──► out/prompt.md, out/pending.json
  2. Claude Code               reads out/prompt.md, writes the digest    ──► out/draft.json
  3. pnpm newsletter:send      validate draft (Zod), render, send        ──► email + data/state.json
```

If the draft is invalid (wrong shape or item ids that do not exist), `newsletter:send` prints the exact errors and Claude fixes the file and retries. Right after a successful send the hand-off files are deleted, so a second `send` fails instead of emailing twice; other send failures are not retried for the same reason.

Progress goes to stderr and the final status line (`READY`, `NOTHING_NEW`, `DONE`) to stdout.

| Layer | Folder | Notes |
|---|---|---|
| Sources | `src/sources/` | One module per source type. Each implements `Source`; a failing source never breaks the run. |
| Pipeline | `src/pipeline/` | `prepareRun` (collect) and `publishRun` (render, send, remember). Items are marked as sent only after a successful send. |
| AI | `src/ai/` | Prompt, output schema and validation. Items get short ids (`i1`, `i2`…) so Claude never writes URLs. |
| Email | `src/email/` | React Email template (HTML + plain text). |
| Delivery | `src/delivery/` | `Sender` port with Resend and file (dry-run) adapters. |
| CLI | `src/cli/` | `prepare`, `send` (scheduled-task mode) and `api` (API mode). |

### Sources

| Section | Source | Method |
|---|---|---|
| News | OpenAI, Google AI, Google DeepMind, Hugging Face blog | RSS |
| News | Anthropic | Sitemap (`lastmod`) + Open Graph tags (no RSS available) |
| Apps | Claude and Gemini release notes | Page diff: only lines that did not exist on the previous run |
| Community | Hacker News | Algolia API, top stories of the last 48 h (Claude filters non-AI) |
| Repos | GitHub | Search API: repos created in the last 7 days in AI topics, sorted by stars, clone spam collapsed |
| Research | Hugging Face Daily Papers | Public API |

ChatGPT release notes are not included: `help.openai.com` blocks automated requests (HTTP 403). OpenAI product news still arrives through its RSS feed.

To add a source, implement `Source` in `src/sources/` and register it in `src/config.ts`.

## Setup

Requirements: Node 22+, pnpm, the Claude desktop app (for the scheduled task).

```bash
pnpm install
pnpm test
```

Create a plain-text `recipients.txt` file in the project root with one address per line (blank lines and lines starting with `#` are ignored; no comments after an address). It is git-ignored: it holds personal addresses, but no secrets. Without it, the comma-separated `NEWSLETTER_RECIPIENTS` variable is used instead; an existing file with no addresses stops the run rather than falling back. Every real run logs which source it used, for example `Recipients: 3 from recipients.txt`.

Run the commands through `pnpm` from the project root: `.env`, `recipients.txt` and `data/state.json` are read relative to the working directory.

```text
# IA Diaria
ana@example.com
luis@example.com
```

Create a `.env` file in the project root for credentials:

| Variable | Description |
|---|---|
| `NEWSLETTER_RECIPIENTS` | Optional fallback when there is no `recipients.txt`: comma-separated recipients |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Send through Gmail SMTP (takes precedence over Resend). Needs 2-Step Verification and an [app password](https://myaccount.google.com/apppasswords). About 500 messages a day |
| `RESEND_API_KEY`, `NEWSLETTER_FROM` | Send through Resend instead. `NEWSLETTER_FROM` is optional with Gmail |
| `GITHUB_TOKEN` | Optional, raises the GitHub Search API rate limit |
| `ANTHROPIC_API_KEY` | Only for API mode |

> Resend without a verified domain: the test sender `onboarding@resend.dev` only delivers to your own account email. Messages to anyone else are accepted by the API but silently dropped.

The provider is picked in `src/delivery/senderFromEnv.ts`; every provider implements the same `Sender` port and sends one message per recipient.

### Commands

```bash
pnpm newsletter:prepare --dry-run   # collect into out/dry/ without email settings or saving state
pnpm newsletter:preview             # render out/dry/draft.json to out/dry/newsletter.html, send nothing
pnpm newsletter:prepare             # real run, phase 1
pnpm newsletter:send                # real run, phase 2: sends and saves data/state.json
```

`prepare` and `publish` are reserved npm/pnpm script names, hence the `newsletter:` prefix.

The first real run only records a baseline for the release-notes pages; changes appear from the second run on.

### Daily schedule (Mac)

The scheduled task `ia-diaria-newsletter` (Claude app → Scheduled) runs every day at 07:00 local time. It runs while the Claude app is open; if the app is closed at that time, it runs on next launch.

To keep it reliable on an always-on Mac:

1. **System Settings → Energy**: prevent automatic sleeping, and start up automatically after a power failure.
2. **System Settings → General → Login Items**: add the Claude app.

The task runs without permission prompts and is told to treat item content as untrusted data: it never browses the web or opens item links, and only writes `out/draft.json`.

### API mode (optional)

`pnpm start:api` runs everything in one process with the Claude API (`claude-opus-5-5`, effort `medium`, server-side fallback enabled). It needs `ANTHROPIC_API_KEY`. `.github/workflows/daily-newsletter.yml` runs this mode manually from GitHub Actions; add a `schedule` trigger and the repository secrets to make it daily.

## Scaling

Generation and delivery are decoupled through the `Sender` port. When the audience grows, add an adapter for a newsletter platform (Buttondown, Beehiiv…) that handles subscriptions, unsubscribe links and GDPR, and switch it in `src/cli/send.ts`. Nothing else changes.
