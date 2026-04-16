import { GoogleGenAI } from "@google/genai";

import { compareWithPrevious } from "@/lib/compare";
import { crawlDomain, formatCrawlForPrompt } from "@/lib/crawl";
import { loadLatestSnapshot, saveSnapshot } from "@/lib/persistence";
import type {
  CitationOpportunity,
  CrawlResult,
  EvidenceObservation,
  EvidenceSection,
  InterpretationField,
  ProgressEvent,
  Recommendation,
  SignalScore,
  VisibilityReport,
} from "@/lib/types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";

const SNAPSHOT_KEYS = [
  ["brandClarity", "Brand clarity"],
  ["categoryClarity", "Category clarity"],
  ["productClarity", "Product clarity"],
  ["icpClarity", "ICP clarity"],
  ["citationReadiness", "Citation readiness"],
  ["contentStructure", "Content structure"],
  ["trustSignals", "Trust and authority"],
  ["answerFriendliness", "Answer-engine friendliness"],
] as const;

const synthesisSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "summary",
    "snapshot",
    "interpretation",
    "blockers",
    "recommendations",
    "opportunities",
    "competitors",
  ],
  properties: {
    summary: {
      type: "object",
      additionalProperties: false,
      required: ["score", "verdict", "explanation", "whatThisMeans"],
      properties: {
        score: { type: "number" },
        verdict: { type: "string" },
        explanation: { type: "string" },
        whatThisMeans: { type: "string" },
      },
    },
    snapshot: {
      type: "array",
      minItems: 8,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "label", "score", "detail"],
        properties: {
          key: { type: "string" },
          label: { type: "string" },
          score: { type: "number" },
          detail: { type: "string" },
        },
      },
    },
    interpretation: {
      type: "object",
      additionalProperties: false,
      required: ["company", "audience", "offering", "confidenceSummary", "uncertainties"],
      properties: {
        company: {
          type: "object",
          additionalProperties: false,
          required: ["value", "confidence", "note", "evidence"],
          properties: {
            value: { type: "string" },
            confidence: { type: "string", enum: ["High", "Medium", "Low"] },
            note: { type: "string" },
            evidence: { type: "array", items: { type: "string" }, maxItems: 3 },
          },
        },
        audience: {
          type: "object",
          additionalProperties: false,
          required: ["value", "confidence", "note", "evidence"],
          properties: {
            value: { type: "string" },
            confidence: { type: "string", enum: ["High", "Medium", "Low"] },
            note: { type: "string" },
            evidence: { type: "array", items: { type: "string" }, maxItems: 3 },
          },
        },
        offering: {
          type: "object",
          additionalProperties: false,
          required: ["value", "confidence", "note", "evidence"],
          properties: {
            value: { type: "string" },
            confidence: { type: "string", enum: ["High", "Medium", "Low"] },
            note: { type: "string" },
            evidence: { type: "array", items: { type: "string" }, maxItems: 3 },
          },
        },
        confidenceSummary: { type: "string" },
        uncertainties: {
          type: "array",
          items: { type: "string" },
          maxItems: 4,
        },
      },
    },
    blockers: {
      type: "array",
      minItems: 2,
      maxItems: 6,
      items: { type: "string" },
    },
    recommendations: {
      type: "object",
      additionalProperties: false,
      required: ["fixNow", "next", "later"],
      properties: {
        fixNow: {
          type: "array",
          minItems: 2,
          maxItems: 4,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["title", "detail", "impact"],
            properties: {
              title: { type: "string" },
              detail: { type: "string" },
              impact: { type: "string" },
            },
          },
        },
        next: {
          type: "array",
          minItems: 2,
          maxItems: 4,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["title", "detail", "impact"],
            properties: {
              title: { type: "string" },
              detail: { type: "string" },
              impact: { type: "string" },
            },
          },
        },
        later: {
          type: "array",
          minItems: 1,
          maxItems: 3,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["title", "detail", "impact"],
            properties: {
              title: { type: "string" },
              detail: { type: "string" },
              impact: { type: "string" },
            },
          },
        },
      },
    },
    opportunities: {
      type: "array",
      minItems: 3,
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "detail", "reason"],
        properties: {
          title: { type: "string" },
          detail: { type: "string" },
          reason: { type: "string" },
        },
      },
    },
    competitors: {
      type: "array",
      maxItems: 2,
      items: { type: "string" },
    },
  },
} as const;

function clampScore(value: number): number {
  return Math.max(18, Math.min(95, Math.round(value)));
}

function statusFromScore(score: number): SignalScore["status"] {
  if (score >= 75) return "strong";
  if (score >= 55) return "mixed";
  return "weak";
}

function safeArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter(Boolean)
    : [];
}

function normalizeRecommendationList(value: unknown, fallback: Recommendation[]): Recommendation[] {
  if (!Array.isArray(value)) return fallback;

  const items = value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      return {
        title: String(record.title || "").trim(),
        detail: String(record.detail || "").trim(),
        impact: String(record.impact || "").trim(),
      };
    })
    .filter((item): item is Recommendation => Boolean(item?.title && item.detail && item.impact));

  return items.length ? items : fallback;
}

function normalizeOpportunityList(value: unknown, fallback: CitationOpportunity[]): CitationOpportunity[] {
  if (!Array.isArray(value)) return fallback;

  const items = value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      return {
        title: String(record.title || "").trim(),
        detail: String(record.detail || "").trim(),
        reason: String(record.reason || "").trim(),
      };
    })
    .filter((item): item is CitationOpportunity => Boolean(item?.title && item.detail && item.reason));

  return items.length ? items : fallback;
}

function normalizeInterpretationField(value: unknown, fallback: InterpretationField): InterpretationField {
  if (!value || typeof value !== "object") return fallback;
  const record = value as Record<string, unknown>;
  const confidence = String(record.confidence || fallback.confidence);

  return {
    value: String(record.value || fallback.value).trim(),
    confidence: ["High", "Medium", "Low"].includes(confidence)
      ? (confidence as InterpretationField["confidence"])
      : fallback.confidence,
    note: String(record.note || fallback.note).trim(),
    evidence: safeArray(record.evidence).length ? safeArray(record.evidence).slice(0, 3) : fallback.evidence,
  };
}

function deriveVerdict(score: number): string {
  if (score >= 84) return "Clear, grounded, and relatively citation-ready.";
  if (score >= 70) return "Understandable, but still uneven for dependable citation.";
  if (score >= 56) return "Partly understandable, but too inconsistent for strong AI visibility.";
  return "Hard to interpret quickly, which likely suppresses citation likelihood.";
}

function deriveWhatThisMeans(score: number, evidence: EvidenceSection): string {
  if (score >= 80) {
    return "The site gives answer engines enough structure to summarize it with reasonable confidence, but there is still room to widen buyer-intent coverage.";
  }

  if (score >= 65) {
    return "The site is readable, but the evidence layer is patchy. Answer engines can infer the company, yet may struggle to cite it consistently in higher-intent answers.";
  }

  return evidence.missingSignals.length
    ? `Right now the site is missing several machine-readable or buyer-intent signals, especially ${evidence.missingSignals.slice(0, 2).join(" and ")}.`
    : "Right now the site needs sharper category, audience, and proof signals before it will feel reliably citable.";
}

function summarizeDetail(score: number, present: string, missing: string): string {
  if (score >= 75) return present;
  if (score >= 55) return `Some of this signal is present, but it is not reinforced consistently across the accessible pages.`;
  return missing;
}

function buildSnapshot(crawl: CrawlResult): SignalScore[] {
  const facts = crawl.facts;
  const homepage = crawl.pages[0];

  const scoreMap = {
    brandClarity: clampScore(
      38 +
        (homepage?.title ? 10 : 0) +
        (homepage?.h1 ? 10 : 0) +
        Math.min(12, facts.pagesWithCompanyIdentity * 6) +
        Math.min(8, facts.pagesWithCanonical * 2),
    ),
    categoryClarity: clampScore(
      32 +
        Math.min(22, facts.repeatedCategoryPhrases.length * 6) +
        Math.min(12, facts.pagesWithUseCaseLanguage * 4) +
        Math.min(10, facts.pagesWithCompanyIdentity * 5),
    ),
    productClarity: clampScore(
      34 +
        Math.min(18, (crawl.facts.pageTypeCounts.product ?? 0) * 9) +
        Math.min(18, facts.pagesWithWorkflowLanguage * 6) +
        Math.min(12, facts.repeatedProductPhrases.length * 4),
    ),
    icpClarity: clampScore(
      30 +
        Math.min(20, facts.repeatedAudiencePhrases.length * 6) +
        Math.min(16, facts.pagesWithUseCaseLanguage * 5) +
        Math.min(8, facts.pagesWithPricingLanguage * 3),
    ),
    citationReadiness: clampScore(
      28 +
        Math.min(18, facts.pagesWithFaqBlocks * 8) +
        Math.min(10, facts.pagesWithDocsOrHelp * 6) +
        Math.min(12, facts.pagesWithComparisonLanguage * 6) +
        Math.min(10, facts.pagesWithPricingLanguage * 4) +
        Math.min(8, facts.pagesWithStructuredData * 3),
    ),
    contentStructure: clampScore(
      36 +
        Math.min(16, crawl.summary.pagesAnalyzed * 4) +
        Math.min(10, crawl.summary.pageTypesFound.length * 3) +
        Math.min(10, facts.navLabelCount > 10 ? 10 : facts.navLabelCount / 2),
    ),
    trustSignals: clampScore(
      28 +
        Math.min(20, facts.pagesWithProofSignals * 6) +
        Math.min(18, facts.pagesWithTrustSignals * 6) +
        Math.min(10, facts.pagesWithStructuredData * 3),
    ),
    answerFriendliness: clampScore(
      30 +
        Math.min(18, facts.pagesWithWorkflowLanguage * 5) +
        Math.min(12, facts.pagesWithFaqBlocks * 6) +
        Math.min(12, facts.pagesWithComparisonLanguage * 6) +
        Math.min(10, facts.pagesWithPricingLanguage * 4),
    ),
  };

  return SNAPSHOT_KEYS.map(([key, label]) => ({
    key,
    label,
    score: scoreMap[key],
    status: statusFromScore(scoreMap[key]),
    detail:
      key === "brandClarity"
        ? summarizeDetail(
            scoreMap[key],
            "Brand naming and identity cues are visible across the pages we could access.",
            "Brand and company identity cues are not reinforced clearly enough across accessible pages.",
          )
        : key === "categoryClarity"
          ? summarizeDetail(
              scoreMap[key],
              "The site repeats enough category language to anchor what the company is.",
              "Category language is too thin or inconsistent, which makes the company harder to classify quickly.",
            )
          : key === "productClarity"
            ? summarizeDetail(
                scoreMap[key],
                "Product and workflow language gives the offering shape beyond a headline.",
                "The product is still described too abstractly for confident summarization.",
              )
            : key === "icpClarity"
              ? summarizeDetail(
                  scoreMap[key],
                  "The target buyer or team appears explicitly in the accessible pages.",
                  "The target buyer or team is not stated crisply enough across accessible pages.",
                )
              : key === "citationReadiness"
                ? summarizeDetail(
                    scoreMap[key],
                    "There are enough explanatory pages to support direct citation and summarization.",
                    "There is not yet enough FAQ, docs, pricing, or comparison content for strong citation readiness.",
                  )
                : key === "contentStructure"
                  ? summarizeDetail(
                      scoreMap[key],
                      "The site exposes a healthy mix of page types and machine-readable structure.",
                      "The crawl found limited page variety or structure, which narrows what answer engines can use.",
                    )
                  : key === "trustSignals"
                    ? summarizeDetail(
                        scoreMap[key],
                        "Proof, trust, or structured data signals are visible in the crawl.",
                        "Proof, trust, and authority signals are thin in the accessible pages.",
                      )
                    : summarizeDetail(
                        scoreMap[key],
                        "The content includes useful answer-oriented patterns like workflows, pricing, or FAQs.",
                        "The content still lacks enough direct answer-oriented material for higher-confidence reuse.",
                      ),
  }));
}

function buildObservation(
  key: string,
  label: string,
  status: EvidenceObservation["status"],
  finding: string,
  details: string[],
  supportingPages: CrawlResult["pages"],
  filter: (page: CrawlResult["pages"][number]) => boolean,
): EvidenceObservation {
  return {
    key,
    label,
    status,
    finding,
    details,
    supportingPages: supportingPages
      .filter(filter)
      .slice(0, 3)
      .map((page) => ({ url: page.url, title: page.title || page.h1 || page.pageType, pageType: page.pageType })),
  };
}

function buildEvidence(crawl: CrawlResult): EvidenceSection {
  const facts = crawl.facts;
  const pages = crawl.pages;

  const observedSignals: EvidenceObservation[] = [
    buildObservation(
      "coverage",
      "Coverage",
      crawl.summary.pagesAnalyzed >= 6 ? "present" : crawl.summary.pagesAnalyzed >= 4 ? "mixed" : "absent",
      `Observed: ${crawl.summary.pagesAnalyzed} pages were analyzed across ${crawl.summary.pageTypesFound.length} page types.`,
      [
        `${crawl.summary.pagesDiscovered} pages were discovered in total.`,
        `${crawl.summary.pagesSkipped} pages were skipped or blocked during the crawl.`,
      ],
      pages,
      () => true,
    ),
    buildObservation(
      "faq-coverage",
      "FAQ and docs coverage",
      facts.pagesWithFaqBlocks || facts.pagesWithDocsOrHelp >= 2 ? "present" : facts.pagesWithDocsOrHelp >= 1 ? "mixed" : "absent",
      facts.faqCount
        ? `Observed: FAQ coverage is present, with ${facts.faqCount} accessible question-style blocks found.`
        : facts.pagesWithDocsOrHelp
          ? `Observed: docs or help content exists, but question-style FAQ coverage is still thin.`
          : `Observed: FAQ and docs coverage was thin, with no clear explanatory hub detected.`,
      [
        `${facts.pagesWithDocsOrHelp} docs, help, FAQ, or glossary pages were found.`,
        `${facts.faqCount} question-style FAQ blocks were extracted.`,
      ],
      pages,
      (page) => page.faqBlocks.length > 0 || ["docs", "faq", "glossary"].includes(page.pageType),
    ),
    buildObservation(
      "pricing-language",
      "Pricing language",
      facts.pagesWithPricingLanguage >= 2 ? "present" : facts.pagesWithPricingLanguage === 1 ? "mixed" : "absent",
      facts.pagesWithPricingLanguage
        ? `Observed: pricing language is present on ${facts.pagesWithPricingLanguage} page${facts.pagesWithPricingLanguage > 1 ? "s" : ""}.`
        : `Observed: pricing language was not clearly detected in the accessible crawl.`,
      [
        `${facts.pricingLanguageCount} pricing-oriented passages were captured.`,
        facts.pageTypeCounts.pricing ? `A dedicated pricing page was discovered.` : `A dedicated pricing page was not discovered.`,
      ],
      pages,
      (page) => page.pricingSignals.length > 0 || page.pageType === "pricing",
    ),
    buildObservation(
      "comparison-language",
      "Comparison language",
      facts.pagesWithComparisonLanguage >= 1 ? "present" : "absent",
      facts.pagesWithComparisonLanguage
        ? `Observed: comparison-style language appeared on ${facts.pagesWithComparisonLanguage} page${facts.pagesWithComparisonLanguage > 1 ? "s" : ""}.`
        : `Observed: comparison or alternatives language was not found in the accessible crawl.`,
      [
        `${facts.comparisonMentions} comparison-oriented passages were extracted.`,
        facts.pageTypeCounts.compare ? `A comparison page type was discovered.` : `No compare or alternatives page was discovered.`,
      ],
      pages,
      (page) => page.comparisonSignals.length > 0 || page.pageType === "compare",
    ),
    buildObservation(
      "use-case-language",
      "Use-case language",
      facts.pagesWithUseCaseLanguage >= 2 ? "present" : facts.pagesWithUseCaseLanguage === 1 ? "mixed" : "absent",
      facts.pagesWithUseCaseLanguage
        ? `Observed: use-case phrasing appeared on ${facts.pagesWithUseCaseLanguage} page${facts.pagesWithUseCaseLanguage > 1 ? "s" : ""}.`
        : `Observed: use-case phrasing was limited, which makes buyer-fit harder to infer.`,
      [
        `${facts.useCaseMentions} use-case passages were extracted.`,
        `${facts.workflowMentions} workflow or implementation passages were extracted.`,
      ],
      pages,
      (page) => page.useCaseSignals.length > 0 || page.workflowSignals.length > 0 || page.pageType === "use-cases",
    ),
    buildObservation(
      "proof-trust",
      "Proof and trust",
      facts.pagesWithProofSignals + facts.pagesWithTrustSignals >= 3 ? "present" : facts.pagesWithProofSignals + facts.pagesWithTrustSignals >= 1 ? "mixed" : "absent",
      facts.pagesWithProofSignals || facts.pagesWithTrustSignals
        ? `Observed: proof or trust markers appeared across ${new Set([...pages.filter((page) => page.proofSignals.length > 0 || page.trustSignals.length > 0).map((page) => page.url)]).size} page${new Set([...pages.filter((page) => page.proofSignals.length > 0 || page.trustSignals.length > 0).map((page) => page.url)]).size !== 1 ? "s" : ""}.`
        : `Observed: proof loops were weak, with few customer, results, or trust signals captured.`,
      [
        `${facts.proofMentions} proof-oriented passages were extracted.`,
        `${facts.trustMentions} trust-oriented passages were extracted.`,
        facts.pagesWithStructuredData ? `Structured data appeared on ${facts.pagesWithStructuredData} page${facts.pagesWithStructuredData > 1 ? "s" : ""}.` : `Structured data was not detected.`,
      ],
      pages,
      (page) => page.proofSignals.length > 0 || page.trustSignals.length > 0 || page.schemaTypes.length > 0,
    ),
  ];

  const strongestPages = [...pages]
    .map((page) => ({
      url: page.url,
      title: page.title || page.h1 || page.pageType,
      pageType: page.pageType,
      reason:
        page.pageType === "homepage"
          ? "Core positioning, category language, and above-the-fold framing."
          : page.pageType === "pricing"
            ? "Buyer-intent pricing and packaging evidence."
            : page.pageType === "docs"
              ? "Explanatory depth and implementation clarity."
              : page.pageType === "compare"
                ? "Alternatives and evaluation intent."
                : page.pageType === "customers"
                  ? "Proof, outcomes, and customer evidence."
                  : page.pageType === "use-cases"
                    ? "Audience fit and workflow specificity."
                    : "Supplementary crawl evidence.",
      score:
        (page.pageType === "homepage" ? 100 : 0) +
        page.pricingSignals.length * 8 +
        page.faqBlocks.length * 8 +
        page.workflowSignals.length * 6 +
        page.proofSignals.length * 6 +
        page.comparisonSignals.length * 6 +
        page.schemaTypes.length * 4,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((page) => ({ url: page.url, title: page.title, pageType: page.pageType, reason: page.reason }));

  const missingSignals = [
    facts.pagesWithFaqBlocks ? null : "clear FAQ coverage",
    facts.pagesWithComparisonLanguage ? null : "comparison-oriented content",
    facts.pagesWithPricingLanguage ? null : "pricing language",
    facts.pagesWithStructuredData ? null : "structured organization or product data",
    facts.pagesWithUseCaseLanguage ? null : "use-case language",
    facts.pagesWithProofSignals ? null : "proof-rich customer evidence",
  ].filter((item): item is string => Boolean(item));

  const summary = [
    `${crawl.summary.pagesAnalyzed} accessible pages were analyzed.`,
    `${crawl.summary.pageTypesFound.join(", ")} page types were found.`,
    missingSignals.length
      ? `The thinnest signals were ${missingSignals.slice(0, 3).join(", ")}.`
      : `The crawl found a reasonably balanced set of evidence signals.`,
  ].join(" ");

  return {
    summary,
    strongestPages,
    snippets: pages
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
                : page.pageType === "use-cases"
                  ? 88
                  : page.pageType === "customers"
                    ? 86
                    : 75,
      }))
      .filter((item) => item.snippet)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((item) => ({
        label: item.label,
        snippet: item.snippet,
        pageUrl: item.pageUrl,
        pageTitle: item.pageTitle,
      })),
    observedSignals,
    missingSignals,
    pageTypeBreakdown: Object.entries(crawl.facts.pageTypeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => ({ type, count })),
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function inferBrandName(crawl: CrawlResult): string {
  const title = crawl.pages[0]?.title || "";
  const beforeDivider = title.split(/[|\-–:]/)[0]?.trim();
  if (beforeDivider && beforeDivider.length < 48) {
    return beforeDivider;
  }

  return crawl.domain
    .split(".")[0]
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function fallbackInterpretation(crawl: CrawlResult, evidence: EvidenceSection): VisibilityReport["interpretation"] {
  const brand = inferBrandName(crawl);
  const homepage = crawl.pages[0];
  const combined = crawl.pages.map((page) => [page.title, page.description, page.bodyText].join(" ")).join(" ");
  const audienceEvidence = crawl.facts.repeatedAudiencePhrases;
  const offeringEvidence = [homepage?.description, homepage?.h1, ...crawl.facts.repeatedProductPhrases].filter(Boolean) as string[];

  return {
    company: {
      value: `${brand} appears to be a company with a public web presence, but the exact category still depends on clearer repeated category language.`,
      confidence: crawl.facts.repeatedCategoryPhrases.length >= 2 ? "High" : "Medium",
      note: "This read is grounded in homepage metadata, repeated headings, and the page types found during the crawl.",
      evidence: [homepage?.title, homepage?.description, ...crawl.facts.repeatedCategoryPhrases].filter(Boolean).slice(0, 3) as string[],
    },
    audience: {
      value: audienceEvidence.length
        ? capitalize(audienceEvidence[0])
        : /developers|engineering|api/i.test(combined)
          ? "Developers and technical teams"
          : /finance|treasury|billing|payments/i.test(combined)
            ? "Finance teams and revenue operators"
            : /sales|marketing|support/i.test(combined)
              ? "Commercial or go-to-market teams"
              : "The target audience is still too implicit in the accessible pages",
      confidence: audienceEvidence.length >= 2 ? "High" : audienceEvidence.length === 1 ? "Medium" : "Low",
      note: "Sharper role, team, or company-size language would reduce ambiguity here.",
      evidence: audienceEvidence.slice(0, 3),
    },
    offering: {
      value:
        homepage?.description ||
        homepage?.h1 ||
        "The primary product or service is still described too abstractly in the accessible pages.",
      confidence: offeringEvidence.length >= 2 ? "Medium" : "Low",
      note: "Models will lean on the homepage and explanatory pages first, so product language needs to stay consistent across them.",
      evidence: offeringEvidence.slice(0, 3),
    },
    confidenceSummary:
      evidence.missingSignals.length >= 3
        ? "The site is inferable at a high level, but confidence drops once we ask who it is for, what exactly it does, and where an answer engine could cite it from."
        : "The site offers a usable surface for interpretation, but some higher-intent details still need stronger reinforcement.",
    uncertainties: [
      crawl.facts.pagesWithComparisonLanguage ? null : "Comparison or alternatives language is still limited.",
      crawl.facts.pagesWithFaqBlocks ? null : "Buyer-intent question coverage is still thin.",
      crawl.facts.pagesWithStructuredData ? null : "Structured data was not detected on the accessible pages.",
      crawl.summary.pagesSkipped ? `Some pages were skipped during the crawl, which may hide additional evidence.` : null,
    ].filter((item): item is string => Boolean(item)).slice(0, 4),
  };
}

function coerceSnapshot(raw: unknown, fallback: SignalScore[]): SignalScore[] {
  if (!Array.isArray(raw)) return fallback;

  const byKey = new Map(
    raw
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const record = item as Record<string, unknown>;
        const key = String(record.key || "").trim();
        if (!key) return null;
        const score = clampScore(Number(record.score || 0));
        return [
          key,
          {
            key,
            label: String(record.label || "").trim(),
            score,
            status: statusFromScore(score),
            detail: String(record.detail || "No detail provided.").trim(),
          },
        ] as const;
      })
      .filter(Boolean) as Array<readonly [string, SignalScore]>,
  );

  return fallback.map((signal) => {
    const override = byKey.get(signal.key);
    return override
      ? {
          ...signal,
          label: override.label || signal.label,
          score: override.score,
          status: statusFromScore(override.score),
          detail: override.detail,
        }
      : signal;
  });
}

function buildFallbackReport(crawl: CrawlResult, evidence: EvidenceSection, reason?: string): VisibilityReport {
  const snapshot = buildSnapshot(crawl);
  const overall = clampScore(snapshot.reduce((sum, item) => sum + item.score, 0) / snapshot.length);
  const blockers: string[] = [];
  const fixNow: Recommendation[] = [];
  const next: Recommendation[] = [];
  const later: Recommendation[] = [];
  const opportunities: CitationOpportunity[] = [];

  if (!crawl.facts.pagesWithFaqBlocks && !crawl.facts.pagesWithDocsOrHelp) {
    blockers.push("FAQ and explanatory coverage is thin, so answer engines have limited buyer-intent material to cite.");
    fixNow.push({
      title: "Publish a concise FAQ or explainer hub",
      detail: "Answer the core buyer questions directly: what it is, who it is for, how it works, and what implementation looks like.",
      impact: "Gives answer engines more direct material for accurate summaries and citations.",
    });
  }

  if (!crawl.facts.pagesWithComparisonLanguage) {
    blockers.push("Comparison language was not found, which weakens visibility in vendor-evaluation and alternatives questions.");
    fixNow.push({
      title: "Create a comparison or alternatives page",
      detail: "Publish a page that explains how your approach differs from the status quo and from adjacent alternatives.",
      impact: "Improves coverage for high-intent recommendation and shortlisting answers.",
    });
  }

  if (!crawl.facts.pagesWithUseCaseLanguage) {
    blockers.push("Use-case and audience language is still too thin, so the product can be understood without being clearly matched to the right buyer.");
    fixNow.push({
      title: "State the ideal buyer and workflow above the fold",
      detail: "Add one plain-English line that says who the product is for and what operational job it handles.",
      impact: "Improves category matching and audience alignment in model interpretation.",
    });
  }

  if (!crawl.facts.pagesWithPricingLanguage) {
    next.push({
      title: "Add a pricing explainer",
      detail: "Even if full pricing is gated, explain packaging logic, plan shape, and what drives cost.",
      impact: "Strengthens budget and evaluation intent coverage.",
    });
  }

  if (!crawl.facts.pagesWithProofSignals) {
    next.push({
      title: "Add proof-rich evidence blocks",
      detail: "Show customers, outcomes, metrics, and implementation examples near your main claims.",
      impact: "Raises trust and gives answer engines stronger factual anchors.",
    });
  }

  if (!crawl.facts.pagesWithStructuredData) {
    later.push({
      title: "Add lightweight structured data",
      detail: "Use Organization, Product, FAQPage, and Breadcrumb schema where it fits.",
      impact: "Improves machine readability and reinforces entity clarity.",
    });
  }

  later.push({
    title: "Turn feature pages into citation-ready pages",
    detail: "Rewrite them around specific workflows, outcomes, and evidence rather than broad feature claims.",
    impact: "Makes deeper pages more reusable in buyer-intent answers.",
  });

  opportunities.push(
    {
      title: "FAQ hub",
      detail: "Cover buyer questions, objections, pricing basics, and implementation in a short question-led surface.",
      reason: "Question-style pages are easy for models to quote and compress into direct answers.",
    },
    {
      title: "Comparison pages",
      detail: "Explain alternatives, category distinctions, and who should choose this approach.",
      reason: "Comparison content maps directly to how buyers ask AI systems for options.",
    },
    {
      title: "Implementation page",
      detail: "Document setup, rollout, integrations, and expected time-to-value.",
      reason: "Implementation clarity improves higher-intent visibility and shortlisting confidence.",
    },
    {
      title: "Use-case pages",
      detail: "Create pages for the main workflows, teams, or outcomes you support.",
      reason: "Use-case pages make buyer fit much easier to infer and cite.",
    },
  );

  if (!blockers.length) {
    blockers.push("The site is reasonably understandable, but the strongest evidence still clusters around a few pages rather than forming a broad citation surface.");
  }

  return {
    domain: crawl.domain,
    analyzedAt: new Date().toISOString(),
    sourceNote: reason
      ? `Gemini was unavailable, so this run used deterministic crawl evidence and heuristic scoring from accessible public pages.`
      : `This report is grounded in public-web evidence and does not claim direct reads from closed answer engines.`,
    summary: {
      score: overall,
      verdict: deriveVerdict(overall),
      explanation: snapshot.find((item) => item.key === "citationReadiness")?.detail || evidence.summary,
      whatThisMeans: deriveWhatThisMeans(overall, evidence),
    },
    snapshot,
    interpretation: fallbackInterpretation(crawl, evidence),
    evidence,
    blockers: blockers.slice(0, 6),
    recommendations: {
      fixNow: fixNow.slice(0, 4),
      next: (next.length ? next : [
        {
          title: "Tighten metadata and headings",
          detail: "Make titles, descriptions, and H2 language reinforce the same category and buyer story across key pages.",
          impact: "Improves shallow-crawl interpretation and consistency.",
        },
        {
          title: "Add workflow examples",
          detail: "Show concrete before-and-after flows so the product is easier to summarize operationally.",
          impact: "Strengthens answer-engine friendliness and buyer fit.",
        },
      ]).slice(0, 4),
      later: later.slice(0, 3),
    },
    opportunities: opportunities.slice(0, 6),
    competitors: [],
    pagesAnalyzed: crawl.pages.map((page) => ({
      url: page.url,
      title: page.title || page.h1 || capitalize(page.pageType),
      pageType: page.pageType,
    })),
    crawlSummary: crawl.summary,
    methodology: [
      "Fetched the homepage and a ranked set of high-value public pages.",
      "Checked robots.txt and sitemap.xml when accessible.",
      "Extracted metadata, headings, internal navigation, schema, FAQ blocks, pricing, comparison, workflow, proof, and trust signals.",
      "Estimated AI-answer readiness from public-web evidence, without claiming direct reads from closed AI systems.",
    ],
    analysisMode: "fallback",
    comparison: null,
  };
}

function normalizeGeminiReport(raw: unknown, crawl: CrawlResult, evidence: EvidenceSection): VisibilityReport {
  const fallback = buildFallbackReport(crawl, evidence);
  if (!raw || typeof raw !== "object") return fallback;

  const record = raw as Record<string, unknown>;
  const summaryRecord = record.summary as Record<string, unknown> | undefined;
  const interpretationRecord = record.interpretation as Record<string, unknown> | undefined;
  const recommendationRecord = record.recommendations as Record<string, unknown> | undefined;

  const snapshot = coerceSnapshot(record.snapshot, fallback.snapshot);
  const overall = clampScore(Number(summaryRecord?.score ?? snapshot.reduce((sum, item) => sum + item.score, 0) / snapshot.length));

  return {
    ...fallback,
    analyzedAt: new Date().toISOString(),
    sourceNote:
      "Based on accessible public pages, crawl-derived evidence, and Gemini synthesis. This prototype does not directly query closed AI-answer platforms.",
    summary: {
      score: overall,
      verdict: String(summaryRecord?.verdict || deriveVerdict(overall)).trim(),
      explanation: String(summaryRecord?.explanation || fallback.summary.explanation).trim(),
      whatThisMeans: String(summaryRecord?.whatThisMeans || deriveWhatThisMeans(overall, evidence)).trim(),
    },
    snapshot,
    interpretation: {
      company: normalizeInterpretationField(interpretationRecord?.company, fallback.interpretation.company),
      audience: normalizeInterpretationField(interpretationRecord?.audience, fallback.interpretation.audience),
      offering: normalizeInterpretationField(interpretationRecord?.offering, fallback.interpretation.offering),
      confidenceSummary: String(interpretationRecord?.confidenceSummary || fallback.interpretation.confidenceSummary).trim(),
      uncertainties: safeArray(interpretationRecord?.uncertainties).slice(0, 4).length
        ? safeArray(interpretationRecord?.uncertainties).slice(0, 4)
        : fallback.interpretation.uncertainties,
    },
    blockers: safeArray(record.blockers).slice(0, 6).length ? safeArray(record.blockers).slice(0, 6) : fallback.blockers,
    recommendations: {
      fixNow: normalizeRecommendationList(recommendationRecord?.fixNow, fallback.recommendations.fixNow).slice(0, 4),
      next: normalizeRecommendationList(recommendationRecord?.next, fallback.recommendations.next).slice(0, 4),
      later: normalizeRecommendationList(recommendationRecord?.later, fallback.recommendations.later).slice(0, 3),
    },
    opportunities: normalizeOpportunityList(record.opportunities, fallback.opportunities).slice(0, 6),
    competitors: safeArray(record.competitors).slice(0, 2),
    analysisMode: "gemini",
  };
}

async function emitProgress(
  onProgress: ((event: ProgressEvent) => void | Promise<void>) | undefined,
  event: ProgressEvent,
) {
  await onProgress?.(event);
}

async function generateGeminiReport(
  crawl: CrawlResult,
  evidence: EvidenceSection,
  onProgress?: (event: ProgressEvent) => void | Promise<void>,
): Promise<VisibilityReport> {
  if (!process.env.GEMINI_API_KEY) {
    return buildFallbackReport(crawl, evidence, "Missing GEMINI_API_KEY.");
  }

  await emitProgress(onProgress, { stage: "synthesizing-report", message: "Synthesizing the evidence into a report with Gemini 2.5 Flash Lite." });
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = `You are generating a premium AI visibility diagnostic for a company website.

Rules:
- Be honest. Do not claim direct access to closed AI systems.
- Base your judgment only on the crawl evidence below.
- Keep language concise, operator-grade, and evidence-aware.
- Make blockers and recommendations specific, not generic.
- Keep snapshot scores as integers from 0 to 100.
- Interpretation fields should be grounded in evidence snippets from the crawl.
- Competitors are optional and should only be included when the category is strongly implied.

The evidence section below is deterministic and should inform your synthesis.

Evidence summary:
${JSON.stringify(evidence, null, 2)}

Crawl data:
${formatCrawlForPrompt(crawl)}`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: synthesisSchema,
      temperature: 0.3,
      topP: 0.9,
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return normalizeGeminiReport(JSON.parse(text), crawl, evidence);
}

export async function analyzeDomain(
  input: string,
  onProgress?: (event: ProgressEvent) => void | Promise<void>,
): Promise<VisibilityReport> {
  const crawl = await crawlDomain(input, onProgress);
  const evidence = buildEvidence(crawl);

  let report: VisibilityReport;
  try {
    report = await generateGeminiReport(crawl, evidence, onProgress);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Unknown Gemini error";
    report = buildFallbackReport(crawl, evidence, reason);
  }

  await emitProgress(onProgress, { stage: "loading-history", message: "Checking for a previous snapshot to compare against." });
  const previous = await loadLatestSnapshot(report.domain);
  report.comparison = compareWithPrevious(previous, report);

  await emitProgress(onProgress, { stage: "saving-snapshot", message: "Saving this run so future reruns can compare observed changes." });
  await saveSnapshot(report);

  await emitProgress(onProgress, { stage: "complete", message: "Diagnostic complete." });
  return report;
}
