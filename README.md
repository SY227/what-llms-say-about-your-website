# Signal Atlas

Signal Atlas helps businesses answer a practical question:

**Do I show up in LLM answers? How? How do I improve?**

Enter a domain, run an evidence-backed public-web crawl, and get a report that tries hard to stay useful even when websites are blocked, rate-limited, JS-heavy, or only partially accessible.

## Core product behavior

Signal Atlas is not a fake multi-platform AI monitor.

It is a business-facing LLM answer visibility product that uses accessible public-web evidence to estimate:
- whether your business is likely to be surfaced
- how it may be phrased or summarized
- what support content is missing
- what changes are most likely to improve future answer visibility

The core workflow stays simple:

**Enter your domain → try lightweight public-web access → recover partial evidence when possible → estimate likely LLM visibility honestly → show what to improve next**

## Reliability hardening in this version

This version focuses on graceful degradation instead of raw crawl failure.

The app now aims to return one of these report modes instead of collapsing into a raw fatal error:
- **full report**
- **partial report**
- **blocked-site report**
- **limited-evidence report**
- **invalid-domain report**

## Crawl strategy

Signal Atlas now uses a layered crawl approach.

### 1. Lightweight fetch first
The app first tries a lightweight server-side fetch using:
- realistic browser-like user agent
- more browser-like headers
- retries with jitter for retryable failures
- protocol and `www` / non-`www` fallback attempts

### 2. Browser fallback when needed
If the homepage is:
- blocked
- rate-limited
- empty
- anti-bot interstitial content
- too thin
- likely JS-heavy

then the app can attempt an optional browser-render fallback.

Important:
- browser fallback is **not** the default path
- it is only attempted when lightweight access is limited enough to justify it
- if browser fallback is unavailable or fails, the app returns a useful blocked or limited report instead of pretending it accessed the site

### 3. Partial crawl retention
If the app can access some pages but not others, it keeps the real evidence it found and builds a partial or limited report from that.

## Failure handling

The crawl layer now classifies common failure types, including:
- `blocked_403`
- `unauthorized_401`
- `rate_limited_429`
- `not_found_404`
- `timeout`
- `redirect_loop`
- `dns_failure`
- `tls_failure`
- `connection_failure`
- `empty_html`
- `js_heavy_or_thin_html`
- `unknown_fetch_error`

These classifications are used to:
- decide whether the app should keep going
- decide whether browser fallback may help
- shape the final report copy honestly
- avoid raw fatal UI errors for expected web failure modes

## What the app now returns under failure

### Blocked-site report
Used when the site blocks lightweight access or behaves like a protected environment.

The report explains:
- that the site blocked lightweight crawl access
- what was attempted
- whether browser fallback was attempted and whether it helped
- what limited signals were still accessible
- what to do next

### Limited-evidence report
Used when the site is accessible only partially or the HTML is too thin / JS-heavy for a strong crawl.

The report explains:
- what was accessible
- what was missing
- why confidence is lower
- what to improve anyway
- whether browser fallback may help on rerun

### Invalid-domain report
Used for malformed or unsupported input.

The report explains:
- why the input could not be analyzed
- examples of valid input

## What is real

- A real Next.js app with a working homepage, analysis flow, and report UI
- A real server-side crawl of the homepage plus a ranked set of high-value public pages when accessible
- Real checks for `robots.txt` and `sitemap.xml` when accessible
- Real extraction of page structure, metadata, internal links, FAQ-style blocks, schema types, and language signals
- Real browser fallback support when Playwright is installed and the environment allows it
- Real blocked-site and limited-evidence report handling
- Real local snapshot persistence for good enough runs in filesystem-capable environments
- Real Gemini-backed synthesis when `GEMINI_API_KEY` is configured
- Real deterministic fallback reporting when Gemini is unavailable or fails
- Real streaming progress updates from the server during analysis

## What is inferred

- The app does **not** directly query closed LLM products like ChatGPT, Gemini app surfaces, Claude, or Perplexity
- The report estimates likely LLM answer visibility from accessible public-web evidence
- The top verdict, interpretation, and recommendations remain inferred layers on top of observed crawl evidence
- The likely answer outputs are simulated or inferred answer patterns based on the crawl, not live captured outputs from closed platforms

## Proof loops

Each completed run can be saved locally by domain, but only when the run is meaningful enough to compare later and the environment supports local filesystem writes.

The app avoids polluting history with junk runs:
- fully blocked runs are not treated like normal report baselines
- limited runs can compare only when they have enough evidence to stay useful
- serverless or read-only deployments may skip local compare history entirely

On a rerun, Signal Atlas compares the new report with the most recent saved snapshot when local history is available, and shows:
- score change
- sub-signal deltas
- blocker movement
- observed evidence changes
- likely impact on future AI answers

## Persistence model

- Local snapshots are stored as JSON files in `data/snapshots/`
- One file per domain
- Each file contains the saved run history for that domain
- The directory is created automatically on first save in local/dev or other filesystem-capable environments
- Deployed serverless environments such as Vercel may disable local proof-loop persistence unless you back it with external storage

## Crawl behavior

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
- retries with jitter for retryable failures
- graceful skipping of blocked pages
- realistic request headers
- protocol and host fallback attempts
- anti-bot interstitial detection where possible
- optional browser-render fallback for blocked or JS-heavy cases
- capped crawl volume to stay practical

## Stack

- Next.js 16
- TypeScript
- Tailwind CSS 4
- `@google/genai` for Gemini 2.5 Flash Lite
- `cheerio` for lightweight HTML parsing
- optional `playwright` for browser fallback when installed

## Local setup

1. Install dependencies

```bash
npm install
```

2. Optional: install Playwright for browser fallback

```bash
npm install playwright
npx playwright install chromium
```

3. Add environment variables

```bash
cp .env.example .env.local
```

Then set your Gemini key in `.env.local`:

```bash
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash-lite
```

4. Start the app

```bash
npm run dev
```

5. Open:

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

- If a site blocks crawling or some pages time out, the app now tries to return a productized blocked or limited report instead of a raw fatal error.
- If Playwright is not installed, browser fallback is simply reported as unavailable.
- If Gemini is missing or fails, the app falls back to deterministic evidence scoring and heuristic recommendations.
- Snapshot files are local prototype storage, not multi-user production persistence.

## What remains future work

- richer anti-bot interstitial detection
- smarter partial evidence recovery when homepage is blocked but sitemap or metadata is still rich
- stronger browser fallback orchestration and caching
- better handling for fully JS-rendered apps with very weak initial HTML
- live multi-LLM testing as a separate, explicit feature rather than inferred visibility
