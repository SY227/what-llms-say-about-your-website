import * as cheerio from "cheerio";

import type {
  CrawlFacts,
  CrawlResult,
  CrawlSummary,
  EvidenceSnippet,
  FaqBlock,
  LinkReference,
  PageDigest,
  ProgressEvent,
} from "@/lib/types";

const USER_AGENT =
  "Mozilla/5.0 (compatible; SignalAtlasBot/1.1; +https://signalatlas.local/bot)";
const REQUEST_TIMEOUT_MS = 12000;
const MAX_SELECTED_PAGES = 8;
const MAX_SITEMAP_URLS = 24;
const MAX_BODY_CHARS = 5200;
const MAX_SNIPPETS = 8;
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

const PAGE_PATTERNS: Array<{ type: string; regex: RegExp; score: number }> = [
  { type: "about", regex: /\/(about|company|story|mission|team|our-story)(\/|$)/i, score: 100 },
  { type: "pricing", regex: /\/(pricing|plans|cost|fees|billing)(\/|$)/i, score: 98 },
  {
    type: "product",
    regex: /\/(product|products|platform|solution|solutions|service|services|features)(\/|$)/i,
    score: 96,
  },
  { type: "use-cases", regex: /\/(use-cases?|customers\/use-cases?|industries|workflow)(\/|$)/i, score: 95 },
  { type: "docs", regex: /\/(docs|documentation|developers|api|reference)(\/|$)/i, score: 94 },
  { type: "faq", regex: /\/(faq|faqs|help|support|knowledge-base)(\/|$)/i, score: 93 },
  { type: "compare", regex: /\/(compare|comparison|alternatives|vs)(\/|$)/i, score: 92 },
  { type: "integrations", regex: /\/(integrations|integration|partners|apps)(\/|$)/i, score: 90 },
  { type: "glossary", regex: /\/(glossary|terms|concepts)(\/|$)/i, score: 88 },
  { type: "customers", regex: /\/(customers|case-studies|case-study|stories|testimonials)(\/|$)/i, score: 86 },
  { type: "security", regex: /\/(security|trust|compliance|privacy)(\/|$)/i, score: 84 },
  { type: "contact", regex: /\/(contact|contact-us|sales)(\/|$)/i, score: 82 },
  { type: "resources", regex: /\/(blog|resources|learn|guides|insights)(\/|$)/i, score: 78 },
];

const CATEGORY_HINTS = [
  "platform",
  "software",
  "tool",
  "service",
  "infrastructure",
  "payments",
  "automation",
  "workspace",
  "crm",
  "analytics",
  "billing",
  "security",
  "customer support",
  "knowledge base",
  "developer platform",
];

const AUDIENCE_HINTS = [
  "developers",
  "engineering teams",
  "finance teams",
  "sales teams",
  "marketing teams",
  "operations teams",
  "product teams",
  "startups",
  "enterprises",
  "small businesses",
  "founders",
  "revops teams",
  "support teams",
];

const PRODUCT_HINTS = [
  "workflow automation",
  "revenue operations",
  "billing",
  "payments",
  "documentation",
  "knowledge base",
  "support automation",
  "data platform",
  "ai assistant",
  "customer messaging",
  "integrations",
  "analytics",
  "crm",
  "infrastructure",
];

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "your",
  "that",
  "from",
  "this",
  "into",
  "about",
  "their",
  "have",
  "will",
  "what",
  "when",
  "where",
  "which",
  "while",
  "more",
  "than",
  "using",
  "used",
  "over",
  "under",
  "through",
  "across",
  "build",
  "built",
  "make",
  "helps",
  "help",
  "team",
  "teams",
  "page",
  "pages",
  "learn",
  "home",
  "pricing",
  "about",
  "contact",
  "blog",
]);

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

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

  const candidates = [`https://${sanitized}`, `https://www.${sanitized}`, `http://${sanitized}`];
  return Array.from(new Set(candidates));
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

function truncate(text: string, length: number): string {
  return text.length <= length ? text : `${text.slice(0, length - 1).trim()}…`;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function normalizeUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = "";
  parsed.searchParams.sort();

  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  const pathname = parsed.pathname === "/" ? "/" : parsed.pathname.replace(/\/+$/, "") || "/";
  const search = parsed.search ? `?${parsed.searchParams.toString()}` : "";

  return `https://${host}${pathname}${search}`;
}

function isSameDomain(candidateUrl: string, baseHost: string): boolean {
  try {
    const hostname = new URL(candidateUrl).hostname.replace(/^www\./, "").toLowerCase();
    return hostname === baseHost || hostname.endsWith(`.${baseHost}`);
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, accept: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      headers: {
        accept,
        "user-agent": USER_AGENT,
      },
      redirect: "follow",
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTextWithRetry(url: string, accept: string): Promise<Response> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchWithTimeout(url, accept);
      if (response.ok || !RETRYABLE_STATUS.has(response.status)) {
        return response;
      }
      lastError = new Error(`${response.status} ${response.statusText}`);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("Unknown fetch error");
    }
  }

  throw lastError || new Error("Request failed");
}

async function fetchHtml(url: string): Promise<{ finalUrl: string; html: string }> {
  const response = await fetchTextWithRetry(url, "text/html,application/xhtml+xml");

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

async function fetchOptionalText(
  url: string,
  accept: string,
): Promise<{ status: "found" | "not_found" | "blocked"; text: string | null; finalUrl: string | null; reason?: string }> {
  try {
    const response = await fetchTextWithRetry(url, accept);

    if (response.status === 404) {
      return { status: "not_found", text: null, finalUrl: null };
    }

    if (!response.ok) {
      return {
        status: response.status >= 400 && response.status < 500 ? "blocked" : "not_found",
        text: null,
        finalUrl: response.url,
        reason: `${response.status} ${response.statusText}`,
      };
    }

    return {
      status: "found",
      text: await response.text(),
      finalUrl: response.url,
    };
  } catch (error) {
    return {
      status: "blocked",
      text: null,
      finalUrl: null,
      reason: error instanceof Error ? error.message : "Unknown error",
    };
  }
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

    return normalizeUrl(resolved.toString());
  } catch {
    return null;
  }
}

function extractUniqueText(items: string[], maxItems = 8): string[] {
  return Array.from(new Set(items.map((item) => normalizeWhitespace(item)).filter(Boolean))).slice(0, maxItems);
}

function looksLikeQuestion(text: string): boolean {
  return /\?$/.test(text) || /^(what|how|why|when|where|who|can|does|is|are)\b/i.test(text);
}

function extractFaqBlocks($: cheerio.CheerioAPI): FaqBlock[] {
  const blocks: FaqBlock[] = [];

  $("details, [data-faq], section, article, div")
    .slice(0, 80)
    .each((_, element) => {
      if (blocks.length >= 6) {
        return false;
      }

      const root = $(element);
      const question = normalizeWhitespace(
        root.find("summary, h2, h3, h4, button").first().text() || root.children("summary, h2, h3, h4, button").first().text(),
      );
      const answer = normalizeWhitespace(root.find("p").slice(0, 2).text());

      if (question.length > 8 && looksLikeQuestion(question) && answer.length > 20) {
        blocks.push({ question, answer: truncate(answer, 220) });
      }
    });

  return blocks;
}

function extractLinks($: cheerio.CheerioAPI, selector: string, baseUrl: string, maxItems = 12): LinkReference[] {
  const links: LinkReference[] = [];

  $(selector)
    .find("a[href]")
    .slice(0, 60)
    .each((_, element) => {
      if (links.length >= maxItems) {
        return false;
      }

      const href = $(element).attr("href");
      const label = normalizeWhitespace($(element).text());
      const absolute = href ? toAbsoluteUrl(href, baseUrl) : null;

      if (!absolute || !label) {
        return;
      }

      if (!links.some((link) => link.url === absolute && link.label === label)) {
        links.push({ label, url: absolute });
      }
    });

  return links;
}

function extractInternalLinks($: cheerio.CheerioAPI, baseUrl: string, baseHost: string): LinkReference[] {
  const links: LinkReference[] = [];

  $("a[href]")
    .slice(0, 180)
    .each((_, element) => {
      const href = $(element).attr("href");
      const absolute = href ? toAbsoluteUrl(href, baseUrl) : null;
      const label = normalizeWhitespace($(element).text());

      if (!absolute || !label || !isSameDomain(absolute, baseHost)) {
        return;
      }

      const pathname = new URL(absolute).pathname.toLowerCase();
      if (pathname.startsWith("/wp-") || /\.(pdf|jpg|jpeg|png|webp|gif|svg|zip)$/i.test(pathname)) {
        return;
      }

      if (!links.some((link) => link.url === absolute && link.label === label)) {
        links.push({ label, url: absolute });
      }
    });

  return links.slice(0, 40);
}

function extractTextBlocks($: cheerio.CheerioAPI): string[] {
  const pieces: string[] = [];

  $("main p, article p, section p, p, li")
    .slice(0, 90)
    .each((_, element) => {
      const text = normalizeWhitespace($(element).text());
      if (text.length > 35) {
        pieces.push(text);
      }
    });

  return pieces;
}

function extractFirstSentenceMatch(text: string, pattern: RegExp): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => normalizeWhitespace(sentence))
    .filter(Boolean);

  return extractUniqueText(sentences.filter((sentence) => pattern.test(sentence)), 3);
}

function collectSchemaTypes($: cheerio.CheerioAPI): string[] {
  const types: string[] = [];

  $("script[type='application/ld+json']").each((_, element) => {
    const raw = $(element).html();
    if (!raw) {
      return;
    }

    try {
      const parsed = JSON.parse(raw) as unknown;
      const queue = Array.isArray(parsed) ? [...parsed] : [parsed];

      while (queue.length) {
        const current = queue.shift();
        if (!current || typeof current !== "object") {
          continue;
        }

        const record = current as Record<string, unknown>;
        const typeValue = record["@type"];
        if (typeof typeValue === "string") {
          types.push(typeValue);
        } else if (Array.isArray(typeValue)) {
          for (const item of typeValue) {
            if (typeof item === "string") {
              types.push(item);
            }
          }
        }

        for (const value of Object.values(record)) {
          if (value && typeof value === "object") {
            if (Array.isArray(value)) {
              queue.push(...value);
            } else {
              queue.push(value);
            }
          }
        }
      }
    } catch {
      // Ignore invalid JSON-LD.
    }
  });

  return extractUniqueText(types, 10);
}

function collectRepeatedPhrases(values: string[]): string[] {
  const counts = new Map<string, number>();

  for (const value of values) {
    const normalized = normalizeWhitespace(value).toLowerCase();
    if (!normalized) continue;

    const tokens = normalized
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOPWORDS.has(token));

    for (let size = 2; size <= 3; size += 1) {
      for (let i = 0; i <= tokens.length - size; i += 1) {
        const phrase = tokens.slice(i, i + size).join(" ");
        if (phrase.length < 8) continue;
        counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
      }
    }
  }

  return Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([phrase]) => phrase)
    .slice(0, 8);
}

function findHintPhrases(text: string, hints: string[]): string[] {
  const lower = text.toLowerCase();
  return hints.filter((hint) => lower.includes(hint)).slice(0, 6);
}

function pickEvidenceSnippet(textBlocks: string[], description: string, headings: string[]): string {
  const candidate = textBlocks.find((text) => text.length > 60) || description || headings[0] || "";
  return truncate(candidate, 220);
}

function extractPageDigest(url: string, html: string, baseHost: string): PageDigest {
  const $ = cheerio.load(html);
  $("script:not([type='application/ld+json']), style, noscript, svg, iframe, form").remove();

  const title = normalizeWhitespace($("title").first().text());
  const description = normalizeWhitespace(
    $("meta[name='description']").attr("content") || $("meta[property='og:description']").attr("content") || "",
  );
  const canonicalUrl = toAbsoluteUrl($("link[rel='canonical']").attr("href") || "", url);
  const h1 = normalizeWhitespace($("h1").first().text());
  const h2s = extractUniqueText($("h2").toArray().map((element) => $(element).text()), 12);
  const h3s = extractUniqueText($("h3").toArray().map((element) => $(element).text()), 12);
  const headings = extractUniqueText([h1, ...h2s, ...h3s], 18);
  const textBlocks = extractTextBlocks($);
  const bodyText = truncate(textBlocks.join("\n"), MAX_BODY_CHARS);
  const pageType = inferPageType(canonicalUrl || url);
  const navigationLabels = extractUniqueText(
    $("header a, nav a")
      .toArray()
      .map((element) => $(element).text()),
    14,
  );
  const footerLinks = extractLinks($, "footer", url, 16);
  const internalLinks = extractInternalLinks($, url, baseHost);
  const faqBlocks = extractFaqBlocks($);
  const schemaTypes = collectSchemaTypes($);
  const robotsMeta = normalizeWhitespace($("meta[name='robots']").attr("content") || "") || null;

  const combinedText = [title, description, headings.join(" "), bodyText].join(" \n ");
  const pricingSignals = extractFirstSentenceMatch(combinedText, /\$|price|pricing|plan|monthly|annual|quote|contact sales/i);
  const comparisonSignals = extractFirstSentenceMatch(combinedText, /compare|comparison|alternative|versus|vs\.?|switch from/i);
  const useCaseSignals = extractFirstSentenceMatch(combinedText, /use case|for teams|for developers|for finance|for sales|for marketing|for ops|for support|for founders|for enterprises/i);
  const workflowSignals = extractFirstSentenceMatch(combinedText, /workflow|implementation|rollout|setup|deploy|onboard|integrate|how it works/i);
  const proofSignals = extractFirstSentenceMatch(combinedText, /trusted by|used by|customer|customers|case study|testimonial|roi|results|logos|millions|billions/i);
  const trustSignals = extractFirstSentenceMatch(combinedText, /security|privacy|soc 2|soc2|gdpr|hipaa|compliance|encryption|trust/i);
  const integrationSignals = extractFirstSentenceMatch(combinedText, /integration|integrations|connects to|works with|api|slack|salesforce|hubspot|shopify|zapier/i);
  const contactSignals = extractFirstSentenceMatch(combinedText, /contact|sales@|support@|book a demo|get in touch|talk to sales/i);
  const companyIdentitySignals = extractFirstSentenceMatch(combinedText, /about us|our mission|company|headquartered|founded|team|contact us/i);
  const repeatedPhrases = collectRepeatedPhrases([title, description, ...headings, ...navigationLabels]);

  return {
    url,
    normalizedUrl: normalizeUrl(canonicalUrl || url),
    canonicalUrl,
    title,
    description,
    pageType,
    h1,
    headings,
    h2s,
    h3s,
    bodyText,
    evidenceSnippet: pickEvidenceSnippet(textBlocks, description, headings),
    navigationLabels,
    footerLinks,
    internalLinks,
    faqBlocks,
    pricingSignals,
    comparisonSignals,
    useCaseSignals,
    workflowSignals,
    proofSignals,
    trustSignals,
    integrationSignals,
    contactSignals,
    companyIdentitySignals,
    schemaTypes,
    repeatedPhrases,
    robotsMeta,
    linkCount: $("a[href]").length,
    jsonLdCount: $("script[type='application/ld+json']").length,
  };
}

function scoreDiscoveredUrl(url: string, label: string, source: "homepage" | "nav" | "footer" | "sitemap"): number {
  const type = inferPageType(url);
  const pathname = new URL(url).pathname.toLowerCase();
  let score = source === "homepage" ? 40 : source === "nav" ? 34 : source === "footer" ? 22 : 18;

  for (const pattern of PAGE_PATTERNS) {
    if (pattern.regex.test(pathname) || pattern.regex.test(`/${label.toLowerCase()}`)) {
      score = Math.max(score, pattern.score + (source === "sitemap" ? -8 : 0));
    }
  }

  if (type === "page") {
    if (/about|pricing|docs|help|faq|integration|compare|use cases|solutions|security|contact|customer/i.test(label)) {
      score += 12;
    }
    if (/blog|resources|learn/i.test(label)) {
      score += 4;
    }
  }

  if (pathname.split("/").filter(Boolean).length > 3) {
    score -= 8;
  }

  return score;
}

function selectBestPages(discovered: Array<{ url: string; label: string; score: number }>): string[] {
  const sorted = [...discovered].sort((a, b) => b.score - a.score);
  const selected: string[] = [];
  const byType = new Map<string, number>();

  for (const item of sorted) {
    const type = inferPageType(item.url);
    const limit = ["customers", "resources", "page"].includes(type) ? 2 : 1;
    const current = byType.get(type) ?? 0;
    if (current >= limit) {
      continue;
    }

    selected.push(item.url);
    byType.set(type, current + 1);

    if (selected.length >= MAX_SELECTED_PAGES - 1) {
      break;
    }
  }

  return selected;
}

function parseRobotsSitemaps(robotsText: string, baseOrigin: string): string[] {
  const sitemapLines = robotsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^sitemap:/i.test(line))
    .map((line) => line.replace(/^sitemap:\s*/i, "").trim());

  if (sitemapLines.length) {
    return sitemapLines;
  }

  return [`${baseOrigin}/sitemap.xml`];
}

function parseSitemapUrls(xml: string): string[] {
  const matches = Array.from(xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi));
  return Array.from(
    new Set(
      matches
        .map((match) => decodeXmlEntities(match[1] || ""))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ).slice(0, MAX_SITEMAP_URLS);
}

function buildFacts(pages: PageDigest[], summary: CrawlSummary): CrawlFacts {
  const combined = pages
    .map((page) => [page.title, page.description, page.headings.join(" "), page.bodyText].join(" \n "))
    .join(" \n ")
    .toLowerCase();

  const pageTypeCounts = pages.reduce<Record<string, number>>((acc, page) => {
    acc[page.pageType] = (acc[page.pageType] ?? 0) + 1;
    return acc;
  }, {});

  return {
    totalWords: combined.split(/\s+/).filter(Boolean).length,
    pagesWithPricingLanguage: pages.filter((page) => page.pricingSignals.length > 0 || page.pageType === "pricing").length,
    pagesWithFaqBlocks: pages.filter((page) => page.faqBlocks.length > 0 || page.pageType === "faq").length,
    pagesWithDocsOrHelp: pages.filter((page) => ["docs", "faq", "glossary"].includes(page.pageType)).length,
    pagesWithComparisonLanguage: pages.filter((page) => page.comparisonSignals.length > 0 || page.pageType === "compare").length,
    pagesWithUseCaseLanguage: pages.filter((page) => page.useCaseSignals.length > 0 || page.pageType === "use-cases").length,
    pagesWithWorkflowLanguage: pages.filter((page) => page.workflowSignals.length > 0).length,
    pagesWithProofSignals: pages.filter((page) => page.proofSignals.length > 0 || page.pageType === "customers").length,
    pagesWithTrustSignals: pages.filter((page) => page.trustSignals.length > 0 || page.pageType === "security").length,
    pagesWithIntegrationSignals: pages.filter((page) => page.integrationSignals.length > 0 || page.pageType === "integrations").length,
    pagesWithCompanyIdentity: pages.filter((page) => page.companyIdentitySignals.length > 0 || page.pageType === "about").length,
    pagesWithStructuredData: pages.filter((page) => page.schemaTypes.length > 0).length,
    pagesWithCanonical: pages.filter((page) => Boolean(page.canonicalUrl)).length,
    pagesWithNoindex: pages.filter((page) => page.robotsMeta?.includes("noindex")).length,
    pricingLanguageCount: pages.reduce((sum, page) => sum + page.pricingSignals.length, 0),
    faqCount: pages.reduce((sum, page) => sum + page.faqBlocks.length, 0),
    comparisonMentions: pages.reduce((sum, page) => sum + page.comparisonSignals.length, 0),
    useCaseMentions: pages.reduce((sum, page) => sum + page.useCaseSignals.length, 0),
    workflowMentions: pages.reduce((sum, page) => sum + page.workflowSignals.length, 0),
    proofMentions: pages.reduce((sum, page) => sum + page.proofSignals.length, 0),
    trustMentions: pages.reduce((sum, page) => sum + page.trustSignals.length, 0),
    integrationMentions: pages.reduce((sum, page) => sum + page.integrationSignals.length, 0),
    navLabelCount: pages.reduce((sum, page) => sum + page.navigationLabels.length, 0),
    footerLinkCount: pages.reduce((sum, page) => sum + page.footerLinks.length, 0),
    pageTypeCounts,
    repeatedCategoryPhrases: collectRepeatedPhrases(pages.flatMap((page) => [page.title, page.description, ...page.headings])).filter(
      (phrase) => CATEGORY_HINTS.some((hint) => phrase.includes(hint.split(" ")[0])),
    ).slice(0, 6),
    repeatedAudiencePhrases: findHintPhrases(combined, AUDIENCE_HINTS).slice(0, 6),
    repeatedProductPhrases: findHintPhrases(combined, PRODUCT_HINTS).slice(0, 6),
    sitemapStatus: summary.sitemapStatus,
    robotsStatus: summary.robotsStatus,
  };
}

function prioritizeSnippets(pages: PageDigest[]): EvidenceSnippet[] {
  return pages
    .map((page) => ({
      label: page.title || page.h1 || page.pageType,
      snippet: page.evidenceSnippet,
      pageUrl: page.url,
      pageTitle: page.title || page.h1 || page.pageType,
      score:
        page.pageType === "homepage"
          ? 100
          : page.pageType === "pricing"
            ? 92
            : page.pageType === "docs"
              ? 90
              : page.pageType === "compare"
                ? 88
                : page.pageType === "use-cases"
                  ? 86
                  : 70,
    }))
    .filter((item) => item.snippet)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SNIPPETS)
    .map((item) => ({
      label: item.label,
      snippet: item.snippet,
      pageUrl: item.pageUrl,
      pageTitle: item.pageTitle,
    }));
}

async function emitProgress(
  onProgress: ((event: ProgressEvent) => void | Promise<void>) | undefined,
  event: ProgressEvent,
) {
  await onProgress?.(event);
}

export async function crawlDomain(
  input: string,
  onProgress?: (event: ProgressEvent) => void | Promise<void>,
): Promise<CrawlResult> {
  await emitProgress(onProgress, { stage: "validating-domain", message: "Validating domain and resolving the homepage." });
  const homepageCandidates = buildCandidates(input);

  let homepage: { finalUrl: string; html: string } | null = null;
  let homepageUrl = "";
  const notes: string[] = [];
  let lastError = "";

  await emitProgress(onProgress, { stage: "fetching-homepage", message: "Fetching the homepage and following redirects if needed." });
  for (const candidate of homepageCandidates) {
    try {
      homepage = await fetchHtml(candidate);
      homepageUrl = homepage.finalUrl;
      break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Unknown error";
      notes.push(`Could not fetch ${candidate}: ${lastError}`);
    }
  }

  if (!homepage || !homepageUrl) {
    throw new Error(lastError || "The domain could not be fetched from this environment.");
  }

  const origin = new URL(homepageUrl).origin;
  const baseHost = new URL(homepageUrl).hostname.replace(/^www\./, "").toLowerCase();
  const domain = baseHost;

  await emitProgress(onProgress, { stage: "checking-robots", message: "Checking robots.txt and crawl constraints." });
  const robotsUrl = `${origin}/robots.txt`;
  const robotsResult = await fetchOptionalText(robotsUrl, "text/plain,*/*");
  if (robotsResult.reason) {
    notes.push(`robots.txt: ${robotsResult.reason}`);
  }

  await emitProgress(onProgress, { stage: "checking-sitemap", message: "Checking sitemap coverage for additional high-value pages." });
  const sitemapCandidates = robotsResult.text ? parseRobotsSitemaps(robotsResult.text, origin) : [`${origin}/sitemap.xml`];
  let sitemapText: string | null = null;
  let sitemapUrl: string | null = null;
  let sitemapStatus: CrawlSummary["sitemapStatus"] = "not_found";

  for (const candidate of sitemapCandidates) {
    const result = await fetchOptionalText(candidate, "application/xml,text/xml,text/plain,*/*");
    if (result.status === "found" && result.text) {
      sitemapText = result.text;
      sitemapUrl = result.finalUrl || candidate;
      sitemapStatus = "found";
      break;
    }

    if (result.status === "blocked") {
      sitemapStatus = "blocked";
    }
  }

  const homepageDigest = extractPageDigest(homepageUrl, homepage.html, baseHost);
  const discovered = new Map<string, { url: string; label: string; score: number }>();

  await emitProgress(onProgress, { stage: "discovering-pages", message: "Discovering likely pricing, docs, FAQ, comparison, and proof pages." });
  const addDiscovered = (url: string, label: string, source: "homepage" | "nav" | "footer" | "sitemap") => {
    if (!isSameDomain(url, baseHost)) {
      return;
    }

    const normalized = normalizeUrl(url);
    if (normalized === normalizeUrl(homepageUrl)) {
      return;
    }

    const existing = discovered.get(normalized);
    const score = scoreDiscoveredUrl(normalized, label, source);
    if (!existing || score > existing.score) {
      discovered.set(normalized, { url: normalized, label, score });
    }
  };

  for (const link of homepageDigest.internalLinks) {
    addDiscovered(link.url, link.label, "homepage");
  }

  for (const link of homepageDigest.navigationLabels.map((label) => ({ label, url: `${origin}/${label.toLowerCase().replace(/\s+/g, "-")}` }))) {
    if (inferPageType(link.url) !== "page") {
      addDiscovered(link.url, link.label, "nav");
    }
  }

  for (const link of homepageDigest.footerLinks) {
    addDiscovered(link.url, link.label, "footer");
  }

  if (sitemapText) {
    for (const sitemapEntry of parseSitemapUrls(sitemapText)) {
      if (!isSameDomain(sitemapEntry, baseHost)) {
        continue;
      }
      addDiscovered(sitemapEntry, inferPageType(sitemapEntry), "sitemap");
    }
  }

  const selectedUrls = selectBestPages(Array.from(discovered.values()));
  const pages: PageDigest[] = [homepageDigest];
  const skippedPages: CrawlSummary["skippedPages"] = [];
  const visited = new Set([homepageDigest.normalizedUrl]);

  await emitProgress(onProgress, { stage: "crawling-pages", message: `Crawling ${selectedUrls.length + 1} high-value pages for evidence.` });
  for (const url of selectedUrls) {
    if (visited.has(url)) {
      continue;
    }

    try {
      const page = await fetchHtml(url);
      const digest = extractPageDigest(page.finalUrl, page.html, baseHost);
      if (visited.has(digest.normalizedUrl)) {
        continue;
      }
      visited.add(digest.normalizedUrl);
      pages.push(digest);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown error";
      skippedPages.push({ url, reason });
      notes.push(`Skipped ${url}: ${reason}`);
    }
  }

  const crawlConstraints = Array.from(new Set(notes.concat(skippedPages.map((page) => `${page.url}: ${page.reason}`)))).slice(0, 8);
  const summary: CrawlSummary = {
    pagesDiscovered: discovered.size + 1,
    pagesSelected: selectedUrls.length + 1,
    pagesAnalyzed: pages.length,
    pagesSkipped: skippedPages.length,
    skippedPages,
    crawlConstraints,
    sitemapStatus,
    robotsStatus: robotsResult.status,
    sitemapUrl,
    robotsUrl,
    pageTypesFound: Array.from(new Set(pages.map((page) => page.pageType))),
    structuredDataDetected: pages.some((page) => page.schemaTypes.length > 0),
  };

  await emitProgress(onProgress, { stage: "extracting-evidence", message: "Extracting evidence patterns, recurring phrases, and missing signals." });
  const facts = buildFacts(pages, summary);

  return {
    input,
    domain,
    origin,
    homepageUrl,
    pages,
    facts,
    summary,
    notes: prioritizeSnippets(pages).map((snippet) => `${snippet.label}: ${snippet.snippet}`),
  };
}

export function formatCrawlForPrompt(crawl: CrawlResult): string {
  const pageSummaries = crawl.pages
    .map((page, index) => {
      return [
        `Page ${index + 1}`,
        `URL: ${page.url}`,
        `Type: ${page.pageType}`,
        `Title: ${page.title || "None"}`,
        `Description: ${page.description || "None"}`,
        `Canonical: ${page.canonicalUrl || "None"}`,
        `Primary heading: ${page.h1 || "None"}`,
        `H2s: ${page.h2s.slice(0, 6).join(" | ") || "None"}`,
        `Navigation labels: ${page.navigationLabels.slice(0, 8).join(" | ") || "None"}`,
        `Footer links: ${page.footerLinks.slice(0, 6).map((link) => link.label).join(" | ") || "None"}`,
        `FAQ count: ${page.faqBlocks.length}`,
        `Pricing signals: ${page.pricingSignals.join(" | ") || "None"}`,
        `Comparison signals: ${page.comparisonSignals.join(" | ") || "None"}`,
        `Use-case signals: ${page.useCaseSignals.join(" | ") || "None"}`,
        `Workflow signals: ${page.workflowSignals.join(" | ") || "None"}`,
        `Proof signals: ${page.proofSignals.join(" | ") || "None"}`,
        `Trust signals: ${page.trustSignals.join(" | ") || "None"}`,
        `Integration signals: ${page.integrationSignals.join(" | ") || "None"}`,
        `Company identity signals: ${page.companyIdentitySignals.join(" | ") || "None"}`,
        `Schema types: ${page.schemaTypes.join(" | ") || "None"}`,
        `Robots meta: ${page.robotsMeta || "None"}`,
        `Evidence snippet: ${page.evidenceSnippet || "None"}`,
        `Body extract: ${page.bodyText || "None"}`,
      ].join("\n");
    })
    .join("\n\n");

  const factLines = Object.entries(crawl.facts)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : typeof value === "object" ? JSON.stringify(value) : value}`)
    .join("\n");

  const crawlSummary = [
    `Pages discovered: ${crawl.summary.pagesDiscovered}`,
    `Pages selected: ${crawl.summary.pagesSelected}`,
    `Pages analyzed: ${crawl.summary.pagesAnalyzed}`,
    `Pages skipped: ${crawl.summary.pagesSkipped}`,
    `Sitemap status: ${crawl.summary.sitemapStatus}`,
    `Robots status: ${crawl.summary.robotsStatus}`,
    `Structured data detected: ${crawl.summary.structuredDataDetected}`,
    `Page types found: ${crawl.summary.pageTypesFound.join(", ")}`,
    `Crawl constraints: ${crawl.summary.crawlConstraints.join(" | ") || "None"}`,
  ].join("\n");

  return [
    `Domain: ${crawl.domain}`,
    `Origin: ${crawl.origin}`,
    `Homepage: ${crawl.homepageUrl}`,
    "",
    "Crawl summary:",
    crawlSummary,
    "",
    "Derived facts:",
    factLines,
    "",
    "Captured pages:",
    pageSummaries,
  ].join("\n");
}
