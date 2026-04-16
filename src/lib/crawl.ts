import * as cheerio from "cheerio";

import type { CrawlFacts, CrawlResult, PageDigest } from "@/lib/types";

const USER_AGENT =
  "Mozilla/5.0 (compatible; VisibilityDiagnosticBot/1.0; +https://example.com/bot)";
const REQUEST_TIMEOUT_MS = 12000;
const MAX_PAGES = 5;
const MAX_BODY_CHARS = 4500;

const PAGE_PATTERNS: Array<{ type: string; regex: RegExp; score: number }> = [
  { type: "about", regex: /\/(about|company|story|mission|team)(\/|$)/i, score: 100 },
  { type: "pricing", regex: /\/(pricing|plans|cost)(\/|$)/i, score: 98 },
  {
    type: "product",
    regex: /\/(product|products|platform|solution|solutions|service|services|features)(\/|$)/i,
    score: 94,
  },
  { type: "docs", regex: /\/(docs|documentation|developers|api)(\/|$)/i, score: 92 },
  { type: "faq", regex: /\/(faq|faqs|help|support)(\/|$)/i, score: 90 },
  {
    type: "compare",
    regex: /\/(compare|comparison|alternatives|vs)(\/|$)/i,
    score: 88,
  },
  {
    type: "customers",
    regex: /\/(customers|case-studies|case-study|stories|testimonials)(\/|$)/i,
    score: 84,
  },
  {
    type: "security",
    regex: /\/(security|trust|compliance|privacy)(\/|$)/i,
    score: 82,
  },
  {
    type: "resources",
    regex: /\/(blog|resources|learn|guides|glossary)(\/|$)/i,
    score: 78,
  },
];

function sanitizeInput(input: string): string {
  return input.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

function looksLikeBareDomain(value: string): boolean {
  return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value);
}

function buildCandidates(input: string): string[] {
  const sanitized = sanitizeInput(input);

  if (!looksLikeBareDomain(sanitized)) {
    throw new Error("Enter a valid domain like acme.com or notion.so");
  }

  const candidates = [`https://${sanitized}`, `http://${sanitized}`];
  const parts = sanitized.split(".");

  if (parts.length === 2 && !sanitized.startsWith("www.")) {
    candidates.splice(1, 0, `https://www.${sanitized}`);
  }

  return Array.from(new Set(candidates));
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function truncate(text: string, length: number): string {
  return text.length <= length ? text : `${text.slice(0, length - 1).trim()}…`;
}

function inferPageType(url: string): string {
  try {
    const pathname = new URL(url).pathname || "/";

    if (pathname === "/") {
      return "homepage";
    }

    for (const pattern of PAGE_PATTERNS) {
      if (pattern.regex.test(pathname)) {
        return pattern.type;
      }
    }
  } catch {
    return "page";
  }

  return "page";
}

function scoreCandidateLink(url: string, text: string): number {
  const label = `${url} ${text}`.toLowerCase();
  let score = 0;

  for (const pattern of PAGE_PATTERNS) {
    if (pattern.regex.test(url) || pattern.regex.test(`/${text.toLowerCase()}`)) {
      score = Math.max(score, pattern.score);
    }
  }

  if (/pricing|faq|docs|about|product|solutions|security|customers|compare/i.test(label)) {
    score += 4;
  }

  if (/blog|resources/i.test(label)) {
    score += 2;
  }

  return score;
}

async function fetchWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchHtml(url: string): Promise<{ finalUrl: string; html: string }> {
  const response = await fetchWithTimeout(url);

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) {
    throw new Error(`Expected HTML but received ${contentType || "unknown content"}`);
  }

  return {
    finalUrl: response.url,
    html: await response.text(),
  };
}

function toAbsoluteUrl(href: string, base: string): string | null {
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
    return null;
  }

  try {
    const resolved = new URL(href, base);
    if (!["http:", "https:"].includes(resolved.protocol)) {
      return null;
    }

    const normalized = `${resolved.origin}${resolved.pathname}`.replace(/\/$/, "") || resolved.origin;
    return normalized + (resolved.search || "");
  } catch {
    return null;
  }
}

function extractTextBlocks($: cheerio.CheerioAPI): string[] {
  const pieces: string[] = [];

  $("main p, section p, article p, p, li")
    .slice(0, 45)
    .each((_, element) => {
      const text = normalizeWhitespace($(element).text());
      if (text.length > 35) {
        pieces.push(text);
      }
    });

  return pieces;
}

function extractPageDigest(url: string, html: string): PageDigest {
  const $ = cheerio.load(html);

  $("script, style, noscript, svg, iframe, form").remove();

  const title = normalizeWhitespace($("title").first().text());
  const description = normalizeWhitespace(
    $("meta[name='description']").attr("content") || $("meta[property='og:description']").attr("content") || "",
  );
  const h1 = normalizeWhitespace($("h1").first().text());
  const headings = $("h1, h2, h3")
    .slice(0, 14)
    .toArray()
    .map((element) => normalizeWhitespace($(element).text()))
    .filter(Boolean);
  const bodyText = truncate(extractTextBlocks($).join("\n"), MAX_BODY_CHARS);
  const jsonLdCount = $("script[type='application/ld+json']").length;
  const linkCount = $("a[href]").length;

  return {
    url,
    title,
    description,
    pageType: inferPageType(url),
    h1,
    headings,
    bodyText,
    linkCount,
    jsonLdCount,
  };
}

function buildFacts(pages: PageDigest[]): CrawlFacts {
  const allText = pages
    .map((page) => `${page.title}\n${page.description}\n${page.h1}\n${page.headings.join("\n")}\n${page.bodyText}`)
    .join("\n")
    .toLowerCase();

  const totalWords = allText.split(/\s+/).filter(Boolean).length;

  return {
    hasPricingPage: pages.some((page) => page.pageType === "pricing"),
    hasAboutPage: pages.some((page) => page.pageType === "about"),
    hasDocsOrFaq: pages.some((page) => ["docs", "faq"].includes(page.pageType)),
    hasBlogOrResources: pages.some((page) => page.pageType === "resources"),
    hasUseCaseLanguage: /use case|workflow|teams use|for teams|for [a-z]+ teams|who it's for|who it.s for/i.test(allText),
    hasProofSignals: /case stud|trusted by|customer|testimonial|roi|results|used by|logos/i.test(allText),
    hasStructuredData: pages.some((page) => page.jsonLdCount > 0),
    hasComparisonSignals: /compare|alternative|versus|vs\.? /i.test(allText),
    hasTrustSignals: /security|privacy|soc 2|compliance|gdpr|hipaa|encryption/i.test(allText),
    totalWords,
  };
}

function chooseLinks(homepageUrl: string, html: string): string[] {
  const $ = cheerio.load(html);
  const homepageHost = new URL(homepageUrl).hostname.replace(/^www\./, "");
  const scored = new Map<string, number>();

  $("a[href]").each((_, element) => {
    const href = $(element).attr("href");
    const absolute = href ? toAbsoluteUrl(href, homepageUrl) : null;
    if (!absolute) {
      return;
    }

    try {
      const candidate = new URL(absolute);
      const candidateHost = candidate.hostname.replace(/^www\./, "");
      if (!(candidateHost === homepageHost || candidateHost.endsWith(`.${homepageHost}`))) {
        return;
      }

      const pathname = candidate.pathname.toLowerCase();
      if (
        pathname.startsWith("/wp-") ||
        pathname.includes("/cdn-cgi/") ||
        /\.(pdf|jpg|jpeg|png|webp|gif|svg|zip)$/i.test(pathname)
      ) {
        return;
      }

      const text = normalizeWhitespace($(element).text());
      const score = scoreCandidateLink(absolute, text);
      if (score > 0) {
        scored.set(absolute, Math.max(score, scored.get(absolute) ?? 0));
      }
    } catch {
      return;
    }
  });

  const sorted = Array.from(scored.entries()).sort((a, b) => b[1] - a[1]);
  const selected: string[] = [];
  const typeCounts = new Map<string, number>();

  for (const [url] of sorted) {
    const type = inferPageType(url);
    const limitForType = type === "page" ? 2 : 1;
    const currentCount = typeCounts.get(type) ?? 0;

    if (currentCount >= limitForType) {
      continue;
    }

    selected.push(url);
    typeCounts.set(type, currentCount + 1);

    if (selected.length >= MAX_PAGES - 1) {
      break;
    }
  }

  return selected;
}

export async function crawlDomain(input: string): Promise<CrawlResult> {
  const homepageCandidates = buildCandidates(input);
  const notes: string[] = [];

  let homepage: { finalUrl: string; html: string } | null = null;
  let lastError = "";

  for (const candidate of homepageCandidates) {
    try {
      homepage = await fetchHtml(candidate);
      break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Unknown error";
      notes.push(`Could not fetch ${candidate}: ${lastError}`);
    }
  }

  if (!homepage) {
    throw new Error(lastError || "The domain could not be fetched from this environment.");
  }

  const homepageUrl = homepage.finalUrl;
  const origin = new URL(homepageUrl).origin;
  const domain = new URL(homepageUrl).hostname.replace(/^www\./, "");

  const pages: PageDigest[] = [extractPageDigest(homepageUrl, homepage.html)];

  const candidateLinks = chooseLinks(homepageUrl, homepage.html);

  for (const link of candidateLinks) {
    try {
      const page = await fetchHtml(link);
      if (pages.some((existing) => existing.url === page.finalUrl)) {
        continue;
      }
      pages.push(extractPageDigest(page.finalUrl, page.html));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      notes.push(`Skipped ${link}: ${message}`);
    }
  }

  return {
    input,
    domain,
    origin,
    homepageUrl,
    pages,
    facts: buildFacts(pages),
    notes,
  };
}

export function formatCrawlForPrompt(crawl: CrawlResult): string {
  const pageSummaries = crawl.pages
    .map((page, index) => {
      const headings = page.headings.slice(0, 8).join(" | ") || "None captured";
      return [
        `Page ${index + 1}`,
        `URL: ${page.url}`,
        `Type: ${page.pageType}`,
        `Title: ${page.title || "None"}`,
        `Description: ${page.description || "None"}`,
        `Primary heading: ${page.h1 || "None"}`,
        `Headings: ${headings}`,
        `JSON-LD blocks: ${page.jsonLdCount}`,
        `Body extract: ${page.bodyText || "None"}`,
      ].join("\n");
    })
    .join("\n\n");

  const facts = Object.entries(crawl.facts)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");

  const notes = crawl.notes.length ? crawl.notes.join("\n") : "None";

  return [
    `Domain: ${crawl.domain}`,
    `Origin: ${crawl.origin}`,
    `Homepage: ${crawl.homepageUrl}`,
    "",
    "Derived crawl facts:",
    facts,
    "",
    "Crawler notes:",
    notes,
    "",
    "Captured pages:",
    pageSummaries,
  ].join("\n");
}
