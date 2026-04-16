# Signal Atlas

A low-friction AI visibility diagnostic prototype.

Enter a domain, run a lightweight public-web crawl, then get a polished report on:
- how clearly the site communicates what it is
- where citation readiness is strong or weak
- what to fix first to improve answer-engine visibility

## What is real in this prototype

- A real Next.js app with a polished homepage and report UI
- A real server-side crawl of the homepage plus a few high-value linked pages
- Real extraction of titles, descriptions, headings, body copy, page types, and machine-readable signals
- Real Gemini-backed synthesis when `GEMINI_API_KEY` is configured
- Honest fallback reporting when Gemini is unavailable or fails

## What is inferred

- The app does **not** directly query closed AI-answer systems
- The report estimates answer-engine visibility from accessible public-web evidence, site clarity, and citation-oriented signals
- Optional competitors are only inferred when the category appears clear enough

## Stack

- Next.js 16
- TypeScript
- Tailwind CSS 4
- `@google/genai` for Gemini 2.5 Flash Lite
- `cheerio` for lightweight HTML parsing

## Local setup

1. Install dependencies

```bash
npm install
```

2. Add environment variables

```bash
cp .env.example .env.local
```

Then set your Gemini key in `.env.local`:

```bash
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash-lite
```

3. Start the app

```bash
npm run dev
```

4. Open `http://localhost:3000`

## Notes

- The crawler is intentionally lightweight and only visits a handful of high-value pages.
- If a site blocks access or the environment cannot fetch it, the app returns a graceful fallback diagnostic where possible.
- If Gemini is missing or errors, the report still renders using deterministic heuristics from the crawl.

## Scripts

```bash
npm run dev
npm run lint
npm run build
npm run start
```

## Suggested v2 improvements

- Stream progress from the server instead of simulated client-side steps
- Add richer structured-data extraction and schema validation
- Add smarter page selection for docs, glossary, comparison, and use-case hubs
- Introduce lightweight category benchmarking against peer domains
- Save shareable reports or export PDF snapshots
