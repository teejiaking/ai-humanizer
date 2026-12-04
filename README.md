# Humanly: AI Humanizer

A web app that rewrites AI-generated text so it reads like a person wrote it. It's modeled on the feature set of aihumanize.io, with original copy and design.

## Features

- **Two-pane editor**: paste, type, try a sample, or upload `.txt`, `.md`, `.pdf`, or `.docx` files (up to 10 MB, parsed in the browser). Drag and drop works too.
- **7 writing styles**: General, Academic, Blog, Formal, Informal, Expand, Simplify.
- **3 rewrite strengths**: Quality (light edits), Balance, Enhanced (deep rewrite).
- **Basic and Autopilot modes**: Autopilot rewrites up to 3 times, scores each draft, sends the remaining problems back to the model, and keeps the best version.
- **Lock keywords**: terms you list are kept verbatim. The server checks the result and retries once if a keyword went missing.
- **Lock citations**: author-date citations, `[1]` markers, URLs, DOIs, and direct quotes are detected and kept verbatim.
- **AI-pattern score**: an explainable heuristic (AI-typical vocabulary, sentence rhythm, stock transitions, formulaic constructions, contractions, word length, em dashes) shown for the input and the output, with a breakdown dialog.
- **Versions and history**: rewriting the same text again adds a version you can page through. The last 30 rewrites are stored in the browser's localStorage.
- **Copy, Stop, Ctrl/Cmd + Enter**, toasts, responsive layout, keyboard-accessible dialogs.

The AI-pattern score is not a clone of any third-party detector, and the app doesn't claim to beat specific detectors.

## Quick start

Requires Node.js 20.9 or later.

```bash
npm install
cp .env.example .env.local   # add an API key (optional)
npm run dev                  # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

## AI providers

Set one provider in `.env.local` (see `.env.example` for every option):

| Provider | Variables | Default model |
| --- | --- | --- |
| OpenAI | `OPENAI_API_KEY` | `gpt-6.1-terra` (Chat Completions, `reasoning_effort: low`) |
| Anthropic | `ANTHROPIC_API_KEY` | `claude-sonnet-5-5` (Messages API `2026-10-21`, `effort: low`) |
| Any OpenAI-compatible API | `OPENAI_BASE_URL`, `OPENAI_MODEL`, optional `OPENAI_API_KEY` | your choice |

OpenAI-compatible examples: OpenRouter (`https://openrouter.ai/api/v1`), Groq (`https://api.groq.com/openai/v1`), Gemini (`https://generativelanguage.googleapis.com/v1beta/openai`), Ollama (`http://localhost:11434/v1`).

If both keys are set, OpenAI is used unless `AI_PROVIDER=anthropic`. With no key, the app falls back to a built-in rule-based engine. It removes stock phrases, filler, stiff transitions, and em dashes, adds contractions, and splits run-on sentences. It works offline but only handles English and is weaker than a model.

If a model rejects the reasoning or effort setting, the request is retried once without it.

## How a request works

`POST /api/humanize` with `{ text, style, strength, keywords, lockCitations, pass, seed }` returns `{ output, engine, warnings, missing }`, where `missing` lists locked strings that didn't survive:

1. Same-origin check, per-IP rate limit, JSON and size validation (zod), and word limits: 5 to 3,000 words, or up to 6,000 for Autopilot drafts.
2. Texts over 700 words are split at paragraph boundaries into chunks of about 500 words, which are rewritten in parallel (4 at a time) and joined back with the original paragraph breaks.
3. Each chunk gets a system prompt with the faithfulness rules, natural-style rules, style and strength guides, and any locked keywords or citations. Locked strings missing from the result trigger one retry, then a warning.
4. Autopilot passes 2 and 3 send the previous draft along with the issues the analyzer found in it.

Provider errors map to clear messages (bad key: 502, rate limit or outage: 503, timeout: 504, refusal: 422). Server logs include provider status codes, never user text.

## Configuration notes

- **Limits** are in `src/lib/options.ts` (`MAX_INPUT_WORDS`, file size, Autopilot passes and target score).
- **Branding** (name, headline, sample text) is in `src/lib/site.ts`.
- **Rate limiting** (`RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_SECONDS`) is in memory and per server instance. On serverless or multi-instance deployments, use a shared store such as Redis if you need strict limits.
- The route sets `maxDuration = 60` seconds. Model calls share a 55-second budget.

## Project structure

```
src/app/page.tsx                    Landing page (static) with the humanizer
src/app/api/humanize/route.ts       API route: validation, rate limiting, error mapping
src/components/humanizer/           Client UI: editor, controls, score panel, dialogs, toasts
src/components/site/                Header, footer, landing sections
src/lib/analysis.ts                 AI-pattern analyzer (shared by browser and server)
src/lib/ai-patterns.ts              Pattern lists used by the analyzer and the prompt
src/lib/locks.ts                    Citation detection, keyword checks, masking
src/lib/file-extract.ts             Browser-side .txt/.md/.pdf/.docx extraction
src/lib/history.ts                  localStorage history (useSyncExternalStore)
src/lib/server/humanize.ts          Orchestration: chunking, prompts, lock checks
src/lib/server/providers.ts         OpenAI and Anthropic clients (fetch, retries, timeouts)
src/lib/server/local-engine.ts      Rule-based fallback rewriter
```

## Responsible use

Review every rewrite before you use it, and follow your school's, publisher's, or employer's rules on AI-assisted writing.
