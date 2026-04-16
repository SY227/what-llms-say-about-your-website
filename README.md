# Signal Atlas

Signal Atlas is a low-friction AI visibility diagnostic.

Enter a domain, run a lightweight but evidence-backed public-web crawl, then get a polished report on:
- how clearly the site communicates what it is
- how citation-ready it appears for answer engines
- what evidence was actually found
- what to fix first
- what changed since the previous run

## What changed in this upgrade

This version upgrades the original prototype in four main ways:

1. **Deeper evidence extraction**
   - titles, meta descriptions, H1/H2/H3 headings
   - canonical tags and robots meta
   - internal navigation labels and footer links
   - FAQ blocks
   - pricing, comparison, use-case, workflow, proof, trust, and integration language
   - company identity and contact signals
   - JSON-LD / schema.org types when present
   - repeated category, audience, and product phrases

2. **More reliable crawl coverage**
   - better URL normalization and deduping
   - homepage discovery plus sitemap and robots checks when accessible
   - more page types prioritized, including pricing, docs, FAQ, use cases, integrations, compare, contact, and customers
   - graceful handling of skipped pages instead of failing the full run
   - crawl summary in the report

3. **Proof loops**
   - every run is saved locally by domain
   - a rerun compares the latest result with the previous snapshot
   - the UI separates **observed changes** from **likely impact**

4. **Lighter design system**
   - brighter, calmer, more Apple-like surfaces
   - no dominant dark hero or dashboard panels
   - cleaner section rhythm and more restrained visual hierarchy

## What is real now

- A real Next.js app with a working homepage, analysis flow, and report UI
- A real server-side crawl of the homepage plus a ranked set of high-value public pages
- Real checks for `robots.txt` and `sitemap.xml` when accessible
- Real extraction of page structure, metadata, internal links, FAQ-style blocks, schema types, and language signals
- Real evidence-backed sections in the report
- Real snapshot persistence by domain for rerun comparison
- Real Gemini-backed synthesis when `GEMINI_API_KEY` is configured
- Real fallback reporting when Gemini is unavailable or fails
- Real streaming progress updates from the server during analysis

## What is still inferred

- The app does **not** directly query closed AI-answer systems like ChatGPT, Gemini app surfaces, Perplexity, or others
- The report estimates answer-engine visibility from accessible public-web evidence
- Summary verdicts, interpretation, and recommendations are still an inferred diagnostic layer on top of observed crawl evidence
- Optional competitor suggestions are inferred and only shown when the category is clear enough

## Proof loops

Each completed run is saved locally by domain.

On a rerun, Signal Atlas compares the new report with the most recent saved snapshot and shows:
- score change
- sub-signal deltas
- blocker movement
- observed evidence changes
- likely impact

Examples of the distinction:
- **Observed:** FAQ coverage increased from 1 page to 4 pages.
- **Likely impact:** stronger citation readiness for buyer-intent answers.

## Persistence model

Persistence is intentionally lightweight.

- Snapshots are stored as JSON files in `data/snapshots/`
- One file per domain
- Each file contains the full saved run history for that domain
- The directory is created automatically on first save

This keeps the prototype simple, local, and easy to inspect.

## Crawl behavior

The crawler stays intentionally lightweight, but it is stronger than the original version.

### Discovery sources
- homepage links
- header / nav patterns
- footer links
- sitemap URLs when available
- robots-declared sitemap URLs when available

### Prioritized page types
- homepage
- about
- pricing
- product
- use cases / solutions
- docs / help / FAQ
- glossary
- integrations
- compare / alternatives
- customers / proof pages
- contact
- resources

### Reliability choices
- URL normalization and dedupe
- retries for transient fetch failures
- graceful skipping of blocked pages
- capped crawl volume to stay practical

## Stack

- Next.js 16
- TypeScript
- Tailwind CSS 4
- `@google/genai` for Gemini 2.5 Flash Lite
- `cheerio` for lightweight HTML parsing

No new external dependency was added for persistence or crawl depth in this upgrade.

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

4. Open:

```text
http://localhost:3000
```

## Scripts

```bash
npm run dev
npm run lint
npm run build
npm run start
```

## Notes

- If a site blocks crawling or some pages time out, the app still returns a usable report when possible.
- If Gemini is missing or fails, the app falls back to deterministic evidence scoring and heuristic recommendations.
- Snapshot files are local prototype storage, not multi-user production persistence.

## What remains for v3

If you want to push this toward a fuller multi-LLM citation control room later, the next steps are:

1. Real browser-based fallback for JS-heavy sites
2. Better phrase/entity extraction and schema validation
3. Category benchmarking against chosen peer domains
4. Shareable reports or export views
5. Background rechecks or scheduled reruns
6. Multi-surface prompt testing against open answer environments where legal and practical
7. Better evidence weighting for docs, glossary, implementation, and comparison content
