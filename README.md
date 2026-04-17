# Signal Atlas

Signal Atlas helps businesses answer a practical question:

**Do I show up in LLM answers? How? How do I improve?**

Enter a domain, run an evidence-backed public-web crawl, and get a polished report on:
- whether the business is likely to show up in LLM answers
- how it may be described
- what public-web evidence is supporting that outcome
- what is making the answer vague or causing omission risk
- what to improve first
- what changed since the previous run

## Product direction

Signal Atlas is not a fake multi-platform AI monitor.

It is a business-facing LLM answer visibility product that uses accessible public-web evidence to estimate:
- whether your business is likely to be surfaced
- how it may be phrased or summarized
- what support content is missing
- what changes are most likely to improve future answer visibility

The core workflow stays intentionally simple:

**Enter your domain → see whether your business is likely to show up in LLM answers → see how it may be described → understand why → get specific improvements**

## What changed in this repositioning

This version keeps the existing strengths, but reframes the entire product around the business-facing question above.

### 1. New product framing
The app now prioritizes:
- Do you show up?
- How do you show up?
- How do you improve?

It no longer presents itself primarily as a generic AI visibility diagnostic or citation-readiness audit.

### 2. New report structure
The report is now organized around:
- **Top answer**: your likely LLM visibility
- **How you may show up**: inferred sample answer patterns
- **How you may be described**: what an LLM may infer from the site
- **Why you may or may not show up**: supporting evidence and missing support
- **What to improve**: focused recommendations
- **Proof loop**: what changed in likely LLM visibility since the last run

### 3. Likely answer outputs
The report now includes inferred answer patterns such as:
- likely category answer
- likely buyer-intent answer
- likely weakness or omission
- optional clearer-competitor dynamic when evidence supports it

These are clearly framed as inferred or simulated outputs from accessible evidence, not direct captures from closed LLM systems.

### 4. Proof loops aligned to the new story
Reruns now answer:
- what changed in your likely LLM visibility
- what improved
- what still limits how you show up
- likely impact on future AI answers

## What is real

- A real Next.js app with a working homepage, analysis flow, and report UI
- A real server-side crawl of the homepage plus a ranked set of high-value public pages
- Real checks for `robots.txt` and `sitemap.xml` when accessible
- Real extraction of page structure, metadata, internal links, FAQ-style blocks, schema types, and language signals
- Real evidence-backed report sections
- Real local snapshot persistence by domain for rerun comparison
- Real Gemini-backed synthesis when `GEMINI_API_KEY` is configured
- Real fallback reporting when Gemini is unavailable or fails
- Real streaming progress updates from the server during analysis

## What is inferred

- The app does **not** directly query closed LLM products like ChatGPT, Gemini app surfaces, Claude, or Perplexity
- The report estimates likely LLM answer visibility from accessible public-web evidence
- The top verdict, interpretation, and recommendations are inferred layers on top of observed crawl evidence
- The likely answer outputs are simulated or inferred answer patterns based on the crawl, not live captured outputs from closed platforms
- Optional competitor dynamics are inferred and only shown when category evidence is strong enough

## Proof loops

Each completed run is saved locally by domain.

On a rerun, Signal Atlas compares the new report with the most recent saved snapshot and shows:
- score change
- sub-signal deltas
- blocker movement
- observed evidence changes
- likely impact on future AI answers

Examples of the distinction:
- **Observed:** FAQ coverage increased from 1 page to 4 pages.
- **Likely impact:** your business may now be described more clearly in buyer-intent answers.

## Persistence model

Persistence is intentionally lightweight.

- Snapshots are stored as JSON files in `data/snapshots/`
- One file per domain
- Each file contains the full saved run history for that domain
- The directory is created automatically on first save

## Crawl behavior

The crawler stays intentionally lightweight, but it is stronger than the original version.

### Discovery sources
- homepage links
- header and nav patterns
- footer links
- sitemap URLs when available
- robots-declared sitemap URLs when available

### Prioritized page types
- homepage
- about
- pricing
- product
- use cases and solutions
- docs, help, and FAQ
- glossary
- integrations
- compare and alternatives
- customers and proof pages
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

## What should come next if you later want real multi-LLM live testing

If you later want genuine live testing instead of inferred visibility, the next steps are:

1. Build explicit connectors or browser-based test flows for each supported surface
2. Store prompt sets and test scenarios by intent, not just by domain
3. Capture real answer outputs with timestamps, prompts, and provenance
4. Separate live answer captures from inferred visibility estimates in the UI and data model
5. Add a comparison layer for consistency across multiple LLMs
6. Add safety, rate-limit, and legal review for each external platform you test against
7. Keep the current evidence-backed crawl as the explanation layer for why the live outputs look the way they do
