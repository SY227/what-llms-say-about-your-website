import { GoogleGenAI } from "@google/genai";

import { compareWithPrevious } from "@/lib/compare";
import { crawlDomain, formatCrawlForPrompt } from "@/lib/crawl";
import { getPersistenceAvailability, loadLatestSnapshot, saveSnapshot } from "@/lib/persistence";
import type {
  CitationOpportunity,
  CrawlResult,
  EvidenceObservation,
  EvidenceSection,
  InterpretationField,
  LikelyAnswer,
  ProgressEvent,
  Recommendation,
  ReportKind,
  SignalScore,
  VisibilityReport,
} from "@/lib/types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";

const SNAPSHOT_KEYS = [
  ["businessClarity", "Business clarity"],
  ["audienceClarity", "Audience clarity"],
  ["offeringClarity", "Offering clarity"],
  ["llmVisibilityLikelihood", "LLM visibility likelihood"],
  ["answerSupport", "Answer support"],
  ["trustAndProof", "Trust and proof"],
  ["comparisonReadiness", "Comparison readiness"],
  ["answerClarity", "LLM answer clarity"],
] as const;

const synthesisSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "summary",
    "snapshot",
    "interpretation",
    "likelyAnswers",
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
    likelyAnswers: {
      type: "array",
      minItems: 3,
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "label", "answer", "confidence", "why", "evidence"],
        properties: {
          key: { type: "string" },
          label: { type: "string" },
          answer: { type: "string" },
          confidence: { type: "string", enum: ["High", "Medium", "Low"] },
          why: { type: "string" },
          evidence: { type: "array", items: { type: "string" }, maxItems: 3 },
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
  return Math.max(8, Math.min(95, Math.round(value)));
}

function statusFromScore(score: number): SignalScore["status"] {
  if (score >= 75) return "strong";
  if (score >= 55) return "mixed";
  return "weak";
}

function safeArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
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

function normalizeLikelyAnswers(value: unknown, fallback: LikelyAnswer[]): LikelyAnswer[] {
  if (!Array.isArray(value)) return fallback;
  const items = value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      const confidence = String(record.confidence || "Medium");
      return {
        key: String(record.key || "").trim(),
        label: String(record.label || "").trim(),
        answer: String(record.answer || "").trim(),
        confidence: ["High", "Medium", "Low"].includes(confidence)
          ? (confidence as LikelyAnswer["confidence"])
          : "Medium",
        why: String(record.why || "").trim(),
        evidence: safeArray(record.evidence).slice(0, 3),
      };
    })
    .filter((item): item is LikelyAnswer => Boolean(item?.key && item.label && item.answer && item.why));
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

function deriveVerdict(score: number, reportKind: ReportKind): string {
  if (reportKind === "blocked") return "This site blocked lightweight crawl access.";
  if (reportKind === "limited") return "We could only build a limited-evidence view from this site.";
  if (reportKind === "invalid") return "The domain input could not be analyzed.";
  if (score >= 84) return "You are likely to show up clearly in at least some LLM answers.";
  if (score >= 70) return "You may show up, but the way you are described is still uneven.";
  if (score >= 56) return "You may surface for some questions, but many LLM answers will likely stay vague or skip you.";
  return "You are not yet giving LLMs enough clear support to surface you reliably.";
}

function deriveWhatThisMeans(score: number, evidence: EvidenceSection, reportKind: ReportKind): string {
  if (reportKind === "blocked") {
    return "The app could not access enough public HTML from this environment to produce a full visibility report, but it preserved any limited signals it could still reach.";
  }
  if (reportKind === "limited") {
    return "The site returned some usable public evidence, but access, thin HTML, or JS-heavy rendering reduced confidence in the report.";
  }
  if (reportKind === "invalid") {
    return "Try a clean domain like stripe.com or notion.so, without extra path fragments or malformed input.";
  }
  if (score >= 80) {
    return "Your site gives LLMs enough public-web support to name the business, describe what it does, and reuse some buyer-relevant phrasing with decent confidence.";
  }
  if (score >= 65) {
    return "Your business is understandable from the public site, but key buyer questions are still under-supported, so visibility and phrasing may vary a lot by prompt.";
  }
  return evidence.missingSignals.length
    ? `Right now, your likely LLM visibility is being limited by thin support around ${evidence.missingSignals.slice(0, 2).join(" and ")}.`
    : "Right now, your site needs sharper business, audience, and proof language before LLMs are likely to surface you consistently.";
}

function summarizeDetail(score: number, present: string, missing: string): string {
  if (score >= 75) return present;
  if (score >= 55) return "Some support is present, but it is not reinforced consistently across the accessible pages.";
  return missing;
}

function buildSnapshot(crawl: CrawlResult, reportKind: ReportKind): SignalScore[] {
  const facts = crawl.facts;
  const homepage = crawl.pages[0];
  const penalty = reportKind === "blocked" ? 24 : reportKind === "limited" ? 12 : 0;

  const scoreMap = {
    businessClarity: clampScore(
      38 + (homepage?.title ? 10 : 0) + (homepage?.h1 ? 10 : 0) + Math.min(12, facts.pagesWithCompanyIdentity * 6) + Math.min(8, facts.pagesWithCanonical * 2) - penalty,
    ),
    audienceClarity: clampScore(30 + Math.min(20, facts.repeatedAudiencePhrases.length * 6) + Math.min(16, facts.pagesWithUseCaseLanguage * 5) + Math.min(8, facts.pagesWithPricingLanguage * 3) - penalty),
    offeringClarity: clampScore(34 + Math.min(18, (crawl.facts.pageTypeCounts.product ?? 0) * 9) + Math.min(18, facts.pagesWithWorkflowLanguage * 6) + Math.min(12, facts.repeatedProductPhrases.length * 4) - penalty),
    llmVisibilityLikelihood: clampScore(28 + Math.min(18, facts.pagesWithFaqBlocks * 8) + Math.min(12, facts.pagesWithComparisonLanguage * 6) + Math.min(12, facts.pagesWithUseCaseLanguage * 5) + Math.min(10, facts.pagesWithProofSignals * 4) + Math.min(10, facts.pagesWithPricingLanguage * 4) - penalty),
    answerSupport: clampScore(30 + Math.min(18, facts.pagesWithFaqBlocks * 8) + Math.min(10, facts.pagesWithDocsOrHelp * 6) + Math.min(10, facts.pagesWithStructuredData * 3) + Math.min(12, crawl.summary.pagesAnalyzed * 3) - penalty),
    trustAndProof: clampScore(28 + Math.min(20, facts.pagesWithProofSignals * 6) + Math.min(18, facts.pagesWithTrustSignals * 6) + Math.min(10, facts.pagesWithStructuredData * 3) - penalty),
    comparisonReadiness: clampScore(24 + Math.min(24, facts.pagesWithComparisonLanguage * 12) + Math.min(12, facts.pagesWithPricingLanguage * 5) + Math.min(12, facts.pagesWithUseCaseLanguage * 4) - penalty),
    answerClarity: clampScore(30 + Math.min(16, facts.pagesWithWorkflowLanguage * 5) + Math.min(14, facts.pagesWithUseCaseLanguage * 5) + Math.min(10, facts.pagesWithPricingLanguage * 4) + Math.min(10, facts.pagesWithComparisonLanguage * 5) - penalty),
  };

  return SNAPSHOT_KEYS.map(([key, label]) => ({
    key,
    label,
    score: scoreMap[key],
    status: statusFromScore(scoreMap[key]),
    detail:
      key === "businessClarity"
        ? summarizeDetail(scoreMap[key], "Your site gives a fairly clear read on what the business is and how it should be named.", "The business is still not framed clearly enough across accessible pages.")
        : key === "audienceClarity"
          ? summarizeDetail(scoreMap[key], "The target buyer or team shows up clearly enough for LLMs to reuse.", "The target buyer or team is still too implicit, which makes relevance harder to infer.")
          : key === "offeringClarity"
            ? summarizeDetail(scoreMap[key], "The site explains the product or service with enough specificity to support reuse in answers.", "The offering is still described too abstractly for strong answer visibility.")
            : key === "llmVisibilityLikelihood"
              ? summarizeDetail(scoreMap[key], "There is enough public-web support for the business to plausibly appear in some LLM answers.", "There is not yet enough public-web support for reliable LLM answer visibility.")
              : key === "answerSupport"
                ? summarizeDetail(scoreMap[key], "The site gives LLMs usable support content like FAQs, docs, and explanatory pages.", "The site still lacks enough support content for strong answer reuse.")
                : key === "trustAndProof"
                  ? summarizeDetail(scoreMap[key], "Proof and trust cues give LLMs stronger reasons to describe the business with confidence.", "Trust and proof remain too thin to strongly support recommendation-style answers.")
                  : key === "comparisonReadiness"
                    ? summarizeDetail(scoreMap[key], "The site gives LLMs some material for alternatives and recommendation-style prompts.", "Comparison and alternative framing are too thin, so recommendation prompts may favor clearer competitors.")
                    : summarizeDetail(scoreMap[key], "The current wording is specific enough that an LLM can describe the business fairly clearly.", "The site still leaves too much ambiguity in how the business would be described."),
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
    supportingPages: supportingPages.filter(filter).slice(0, 3).map((page) => ({ url: page.url, title: page.title || page.h1 || page.pageType, pageType: page.pageType })),
  };
}

function buildEvidence(crawl: CrawlResult, reportKind: ReportKind): EvidenceSection {
  const facts = crawl.facts;
  const pages = crawl.pages;

  const observedSignals: EvidenceObservation[] = [
    buildObservation(
      "coverage",
      "Coverage of answer-shaping pages",
      crawl.summary.pagesAnalyzed >= 6 ? "present" : crawl.summary.pagesAnalyzed >= 2 ? "mixed" : "absent",
      `Observed: ${crawl.summary.pagesAnalyzed} public page${crawl.summary.pagesAnalyzed === 1 ? "" : "s"} were analyzed across ${crawl.summary.pageTypesFound.length} page types.`,
      [`${crawl.summary.pagesDiscovered} pages were discovered in total.`, `${crawl.summary.pagesSkipped} pages were skipped or blocked during the crawl.`],
      pages,
      () => true,
    ),
    buildObservation(
      "faq-coverage",
      "Support content for direct answers",
      facts.pagesWithFaqBlocks || facts.pagesWithDocsOrHelp >= 2 ? "present" : facts.pagesWithDocsOrHelp >= 1 ? "mixed" : "absent",
      facts.faqCount ? `Observed: direct-answer support exists, with ${facts.faqCount} accessible FAQ-style blocks found.` : facts.pagesWithDocsOrHelp ? "Observed: docs or help content exists, but direct question-answer support is still thin." : "Observed: there was no clear FAQ or explanatory support hub for likely LLM answers.",
      [`${facts.pagesWithDocsOrHelp} docs, help, FAQ, or glossary pages were found.`, `${facts.faqCount} question-style blocks were extracted.`],
      pages,
      (page) => page.faqBlocks.length > 0 || ["docs", "faq", "glossary"].includes(page.pageType),
    ),
    buildObservation(
      "pricing-language",
      "Buyer-intent support",
      facts.pagesWithPricingLanguage >= 2 ? "present" : facts.pagesWithPricingLanguage === 1 ? "mixed" : "absent",
      facts.pagesWithPricingLanguage ? `Observed: buyer-intent pricing language is present on ${facts.pagesWithPricingLanguage} page${facts.pagesWithPricingLanguage > 1 ? "s" : ""}.` : "Observed: pricing and commercial framing were not clearly detected in the accessible crawl.",
      [`${facts.pricingLanguageCount} pricing-oriented passages were captured.`, facts.pageTypeCounts.pricing ? "A dedicated pricing page was discovered." : "A dedicated pricing page was not discovered."],
      pages,
      (page) => page.pricingSignals.length > 0 || page.pageType === "pricing",
    ),
    buildObservation(
      "comparison-language",
      "Recommendation and alternatives support",
      facts.pagesWithComparisonLanguage >= 1 ? "present" : "absent",
      facts.pagesWithComparisonLanguage ? `Observed: recommendation-style or alternatives language appeared on ${facts.pagesWithComparisonLanguage} page${facts.pagesWithComparisonLanguage > 1 ? "s" : ""}.` : "Observed: comparison or alternatives language was not found, which limits recommendation-style visibility.",
      [`${facts.comparisonMentions} comparison-oriented passages were extracted.`, facts.pageTypeCounts.compare ? "A comparison page type was discovered." : "No compare or alternatives page was discovered."],
      pages,
      (page) => page.comparisonSignals.length > 0 || page.pageType === "compare",
    ),
    buildObservation(
      "use-case-language",
      "Audience and use-case clarity",
      facts.pagesWithUseCaseLanguage >= 2 ? "present" : facts.pagesWithUseCaseLanguage === 1 ? "mixed" : "absent",
      facts.pagesWithUseCaseLanguage ? `Observed: audience and use-case phrasing appeared on ${facts.pagesWithUseCaseLanguage} page${facts.pagesWithUseCaseLanguage > 1 ? "s" : ""}.` : "Observed: audience and use-case phrasing was limited, so buyer fit is harder for LLMs to infer.",
      [`${facts.useCaseMentions} use-case passages were extracted.`, `${facts.workflowMentions} workflow or implementation passages were extracted.`],
      pages,
      (page) => page.useCaseSignals.length > 0 || page.workflowSignals.length > 0 || page.pageType === "use-cases",
    ),
    buildObservation(
      "proof-trust",
      "Trust, proof, and credibility",
      facts.pagesWithProofSignals + facts.pagesWithTrustSignals >= 3 ? "present" : facts.pagesWithProofSignals + facts.pagesWithTrustSignals >= 1 ? "mixed" : "absent",
      facts.pagesWithProofSignals || facts.pagesWithTrustSignals ? `Observed: proof or trust markers appeared across ${new Set([...pages.filter((page) => page.proofSignals.length > 0 || page.trustSignals.length > 0).map((page) => page.url)]).size} page${new Set([...pages.filter((page) => page.proofSignals.length > 0 || page.trustSignals.length > 0).map((page) => page.url)]).size !== 1 ? "s" : ""}.` : "Observed: trust and proof support were weak, with few customer, results, or credibility signals captured.",
      [`${facts.proofMentions} proof-oriented passages were extracted.`, `${facts.trustMentions} trust-oriented passages were extracted.`, facts.pagesWithStructuredData ? `Structured data appeared on ${facts.pagesWithStructuredData} page${facts.pagesWithStructuredData > 1 ? "s" : ""}.` : "Structured data was not detected."],
      pages,
      (page) => page.proofSignals.length > 0 || page.trustSignals.length > 0 || page.schemaTypes.length > 0,
    ),
  ];

  const strongestPages = [...pages]
    .map((page) => ({
      url: page.url,
      title: page.title || page.h1 || page.pageType,
      pageType: page.pageType,
      reason: page.pageType === "homepage" ? "Core business framing and first-impression answer cues." : page.pageType === "pricing" ? "Buyer-intent commercial framing and packaging evidence." : page.pageType === "docs" ? "Explanatory depth and implementation support." : page.pageType === "compare" ? "Alternatives and recommendation-intent support." : page.pageType === "customers" ? "Proof, outcomes, and trust support." : page.pageType === "use-cases" ? "Audience fit and workflow specificity." : "Supplementary answer-shaping evidence.",
      score: (page.pageType === "homepage" ? 100 : 0) + page.pricingSignals.length * 8 + page.faqBlocks.length * 8 + page.workflowSignals.length * 6 + page.proofSignals.length * 6 + page.comparisonSignals.length * 6 + page.schemaTypes.length * 4,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((page) => ({ url: page.url, title: page.title, pageType: page.pageType, reason: page.reason }));

  const missingSignals = [
    facts.pagesWithFaqBlocks ? null : "FAQ coverage",
    facts.pagesWithComparisonLanguage ? null : "comparison content",
    facts.pagesWithPricingLanguage ? null : "pricing or commercial language",
    facts.pagesWithStructuredData ? null : "structured business or product data",
    facts.pagesWithUseCaseLanguage ? null : "audience or use-case language",
    facts.pagesWithProofSignals ? null : "proof-rich customer evidence",
  ].filter((item): item is string => Boolean(item));

  const summary = reportKind === "blocked"
    ? "Access was blocked or heavily limited, so this report is based on partial signals only."
    : reportKind === "limited"
      ? "The crawl found some usable evidence, but access, thin HTML, or JS-heavy rendering reduced confidence."
      : [
          `${crawl.summary.pagesAnalyzed} accessible pages were analyzed.`,
          `${crawl.summary.pageTypesFound.join(", ")} page types were found.`,
          missingSignals.length ? `The thinnest answer-support signals were ${missingSignals.slice(0, 3).join(", ")}.` : "The crawl found a reasonably balanced set of answer-support signals.",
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
        score: page.pageType === "homepage" ? 100 : page.pageType === "pricing" ? 92 : page.pageType === "docs" ? 90 : page.pageType === "use-cases" ? 88 : page.pageType === "customers" ? 86 : 75,
      }))
      .filter((item) => item.snippet)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((item) => ({ label: item.label, snippet: item.snippet, pageUrl: item.pageUrl, pageTitle: item.pageTitle })),
    observedSignals,
    missingSignals,
    pageTypeBreakdown: Object.entries(crawl.facts.pageTypeCounts).sort((a, b) => b[1] - a[1]).map(([type, count]) => ({ type, count })),
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function inferBrandName(crawl: CrawlResult): string {
  const title = crawl.pages[0]?.title || "";
  const beforeDivider = title.split(/[|\-–:]/)[0]?.trim();
  if (beforeDivider && beforeDivider.length < 48) return beforeDivider;
  return crawl.domain.split(".")[0].replace(/[-_]/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function buildFallbackLikelyAnswers(crawl: CrawlResult, interpretation: VisibilityReport["interpretation"], reportKind: ReportKind): LikelyAnswer[] {
  const homepage = crawl.pages[0];
  const brand = inferBrandName(crawl);
  const faqSupport = crawl.facts.pagesWithFaqBlocks || crawl.facts.pagesWithDocsOrHelp;
  const comparisonSupport = crawl.facts.pagesWithComparisonLanguage;
  const pricingSupport = crawl.facts.pagesWithPricingLanguage;
  const proofSupport = crawl.facts.pagesWithProofSignals;

  if (reportKind === "blocked") {
    return [
      {
        key: "blocked-category",
        label: "Likely category answer",
        answer: `${brand} could not be analyzed fully because the site blocked lightweight crawl access from this environment.`,
        confidence: "Low",
        why: "Without enough accessible HTML, any deeper answer pattern would be too speculative.",
        evidence: crawl.fetchAttempts.filter((attempt) => !attempt.ok).map((attempt) => `${attempt.url}${attempt.statusCode ? ` (${attempt.statusCode})` : ""}`).slice(0, 3),
      },
      {
        key: "blocked-buyer-intent",
        label: "Likely buyer-intent answer",
        answer: "Buyer-intent visibility cannot be estimated confidently from this run because key public pages were not accessible.",
        confidence: "Low",
        why: "The crawl could not access enough business, audience, or support content to model likely answers honestly.",
        evidence: crawl.summary.crawlConstraints.slice(0, 3),
      },
      {
        key: "blocked-next-step",
        label: "Likely weakness or omission",
        answer: "The business may still show up in LLM answers, but this run cannot verify that from accessible public HTML here.",
        confidence: "Low",
        why: "This is an access limitation, not proof that the business never appears in answers.",
        evidence: crawl.browserFallback.notes.slice(0, 3),
      },
    ];
  }

  if (reportKind === "limited") {
    return [
      {
        key: "limited-category",
        label: "Likely category answer",
        answer: interpretation.offering.value || `${brand} may be described in broad terms, but the available evidence is thinner than ideal.`,
        confidence: interpretation.offering.confidence,
        why: "The site returned some usable evidence, but not enough for a high-confidence full answer model.",
        evidence: [homepage?.title, homepage?.description, interpretation.offering.evidence[0]].filter(Boolean).slice(0, 3) as string[],
      },
      {
        key: "limited-buyer-intent",
        label: "Likely buyer-intent answer",
        answer: `${brand} may appear for some category or buyer questions, but the wording could stay vague because the crawl captured limited support content.`,
        confidence: "Low",
        why: "Thin or JS-heavy HTML usually reduces the amount of direct support that lightweight analysis can reuse.",
        evidence: crawl.summary.crawlConstraints.slice(0, 3),
      },
      {
        key: "limited-omission",
        label: "Likely weakness or omission",
        answer: "Recommendation-style answers may still favor clearer competitors if this site does not expose enough accessible comparison, proof, or FAQ content.",
        confidence: "Medium",
        why: "Limited evidence makes omission risk harder to reduce confidently.",
        evidence: evidenceFromFacts(crawl).slice(0, 3),
      },
    ];
  }

  const answers: LikelyAnswer[] = [
    {
      key: "category-answer",
      label: "Likely category answer",
      answer: interpretation.offering.value || `${brand} would likely be described as a business with a public site, but the category may still be stated vaguely.`,
      confidence: interpretation.offering.confidence,
      why: faqSupport || crawl.facts.pagesWithUseCaseLanguage ? "The site gives at least some public evidence about what the business does and who it is for." : "The site has limited direct explanatory support, so category answers may stay generic.",
      evidence: [homepage?.title, homepage?.description, interpretation.offering.evidence[0]].filter(Boolean).slice(0, 3) as string[],
    },
    {
      key: "buyer-intent-answer",
      label: "Likely buyer-intent answer",
      answer: crawl.facts.pagesWithUseCaseLanguage || pricingSupport ? `${brand} may show up when a prospect asks category or use-case questions, but the answer will likely depend on how clearly the homepage, use-case, and pricing pages line up.` : `${brand} is less likely to show up clearly in buyer-intent answers because the public site gives limited audience, use-case, or commercial framing.`,
      confidence: crawl.facts.pagesWithUseCaseLanguage && pricingSupport ? "Medium" : "Low",
      why: pricingSupport || crawl.facts.pagesWithUseCaseLanguage ? "Buyer-intent prompts usually depend on clear audience, use-case, and pricing language." : "Those signals were thin in the accessible crawl.",
      evidence: [...crawl.facts.repeatedAudiencePhrases, ...crawl.pages.flatMap((page) => page.pricingSignals.slice(0, 1))].slice(0, 3),
    },
    {
      key: "weakness-or-omission",
      label: "Likely weakness or omission",
      answer: comparisonSupport && proofSupport ? `${brand} may still be surfaced, but answers that compare options could describe competitors more clearly if they publish stronger alternatives, FAQ, or proof content.` : `${brand} may be omitted from recommendation or alternatives answers when competitors provide clearer comparisons, proof, or question-led content.`,
      confidence: comparisonSupport ? "Medium" : "High",
      why: comparisonSupport && proofSupport ? "Recommendation prompts reward sites that combine comparison framing with trust and outcome evidence." : "Those signals are currently limited, so omission risk is higher.",
      evidence: [...crawl.pages.flatMap((page) => page.comparisonSignals.slice(0, 1)), ...crawl.pages.flatMap((page) => page.proofSignals.slice(0, 1)), ...crawl.pages.flatMap((page) => page.faqBlocks.slice(0, 1).map((item) => item.question))].slice(0, 3),
    },
    ...(comparisonSupport
      ? [{
          key: "competitor-clarity",
          label: "A clearer competitor may win because...",
          answer: `If a competitor states the category, buyer, pricing logic, and alternatives more directly than ${brand}, an LLM may favor that competitor in recommendation-style answers.`,
          confidence: "Medium" as const,
          why: "Recommendation answers usually reward the clearest and best-supported public framing.",
          evidence: [...crawl.pages.flatMap((page) => page.comparisonSignals.slice(0, 1)), ...crawl.facts.repeatedAudiencePhrases].slice(0, 3),
        }]
      : []),
  ];

  return answers.slice(0, 4);
}

function evidenceFromFacts(crawl: CrawlResult): string[] {
  return [
    ...crawl.facts.repeatedAudiencePhrases,
    ...crawl.facts.repeatedProductPhrases,
    ...crawl.pages.flatMap((page) => [page.title, page.description].filter(Boolean)).slice(0, 2),
  ].filter(Boolean).slice(0, 3);
}

function fallbackInterpretation(crawl: CrawlResult, evidence: EvidenceSection, reportKind: ReportKind): VisibilityReport["interpretation"] {
  const brand = inferBrandName(crawl);
  const homepage = crawl.pages[0];
  const combined = crawl.pages.map((page) => [page.title, page.description, page.bodyText].join(" ")).join(" ");
  const audienceEvidence = crawl.facts.repeatedAudiencePhrases;
  const offeringEvidence = [homepage?.description, homepage?.h1, ...crawl.facts.repeatedProductPhrases].filter(Boolean) as string[];

  if (reportKind === "blocked") {
    return {
      company: {
        value: `${brand} could not be interpreted confidently because the site blocked or limited lightweight crawl access from this environment.`,
        confidence: "Low",
        note: "This is an access limitation, not a claim that the business has no public presence.",
        evidence: crawl.fetchAttempts.filter((attempt) => !attempt.ok).map((attempt) => `${attempt.url}${attempt.statusCode ? ` (${attempt.statusCode})` : ""}`).slice(0, 3),
      },
      audience: {
        value: "The target audience could not be inferred confidently from this run.",
        confidence: "Low",
        note: "Too little accessible HTML was available to support a reliable answer.",
        evidence: crawl.summary.crawlConstraints.slice(0, 3),
      },
      offering: {
        value: "The product or service could not be described confidently from the accessible HTML in this environment.",
        confidence: "Low",
        note: "A browser-based fallback or a less protected environment may help.",
        evidence: crawl.browserFallback.notes.slice(0, 3),
      },
      confidenceSummary: "Confidence is low because the site blocked or severely limited access to the public HTML needed for a full analysis.",
      uncertainties: [
        "The homepage could not be accessed in a normal lightweight crawl.",
        crawl.browserFallback.attempted && !crawl.browserFallback.succeeded ? "Browser fallback did not recover enough content in this environment." : null,
        crawl.summary.robotsStatus === "blocked" ? "robots.txt could not be read cleanly." : null,
        crawl.summary.sitemapStatus === "blocked" ? "sitemap.xml could not be read cleanly." : null,
      ].filter((item): item is string => Boolean(item)).slice(0, 4),
    };
  }

  if (reportKind === "limited") {
    return {
      company: {
        value: `${brand} appears to be a real business with some accessible public signals, but the business framing is still incomplete from this run.`,
        confidence: crawl.pages.length >= 2 ? "Medium" : "Low",
        note: "Thin HTML, JS-heavy rendering, or partial access reduced confidence.",
        evidence: [homepage?.title, homepage?.description, ...crawl.facts.repeatedCategoryPhrases].filter(Boolean).slice(0, 3) as string[],
      },
      audience: {
        value: audienceEvidence.length ? capitalize(audienceEvidence[0]) : "The target audience is only partially visible from the accessible pages.",
        confidence: audienceEvidence.length >= 2 ? "Medium" : "Low",
        note: "A fuller report would need clearer accessible buyer and use-case language.",
        evidence: audienceEvidence.slice(0, 3),
      },
      offering: {
        value: homepage?.description || homepage?.h1 || "The primary offering is only partly visible from the accessible evidence.",
        confidence: offeringEvidence.length >= 2 ? "Medium" : "Low",
        note: "The app could only build a limited-evidence interpretation from this run.",
        evidence: offeringEvidence.slice(0, 3),
      },
      confidenceSummary: "The site offers some usable evidence, but confidence is reduced because the crawl was incomplete or the HTML was too thin.",
      uncertainties: [
        crawl.primaryFailure?.type === "js_heavy_or_thin_html" ? "The homepage looked too thin or JS-heavy for a strong lightweight crawl." : null,
        crawl.summary.pagesSkipped ? `Some pages were skipped during the crawl, which may hide additional evidence.` : null,
        crawl.browserFallback.attempted && !crawl.browserFallback.succeeded ? "Browser fallback was attempted but did not fully recover the page content." : null,
        crawl.facts.pagesWithStructuredData ? null : "Structured data was not detected on the accessible pages.",
      ].filter((item): item is string => Boolean(item)).slice(0, 4),
    };
  }

  return {
    company: {
      value: `${brand} appears to be a real business with a public site, but the exact business framing still depends on clearer repeated category language.`,
      confidence: crawl.facts.repeatedCategoryPhrases.length >= 2 ? "High" : "Medium",
      note: "This read is grounded in homepage metadata, repeated headings, and the page types found during the crawl.",
      evidence: [homepage?.title, homepage?.description, ...crawl.facts.repeatedCategoryPhrases].filter(Boolean).slice(0, 3) as string[],
    },
    audience: {
      value: audienceEvidence.length ? capitalize(audienceEvidence[0]) : /developers|engineering|api/i.test(combined) ? "Developers and technical teams" : /finance|treasury|billing|payments/i.test(combined) ? "Finance teams and revenue operators" : /sales|marketing|support/i.test(combined) ? "Commercial or go-to-market teams" : "The target audience is still too implicit in the accessible pages",
      confidence: audienceEvidence.length >= 2 ? "High" : audienceEvidence.length === 1 ? "Medium" : "Low",
      note: "Sharper role, team, or company-size language would make likely LLM descriptions more precise.",
      evidence: audienceEvidence.slice(0, 3),
    },
    offering: {
      value: homepage?.description || homepage?.h1 || "The primary product or service is still described too abstractly in the accessible pages.",
      confidence: offeringEvidence.length >= 2 ? "Medium" : "Low",
      note: "LLMs will lean on the homepage and explanatory pages first, so the business description needs to stay consistent across them.",
      evidence: offeringEvidence.slice(0, 3),
    },
    confidenceSummary: evidence.missingSignals.length >= 3 ? "The site is inferable at a high level, but confidence drops once we ask who it is for, what exactly it does, and why it should be included in an answer." : "The site offers a usable surface for interpretation, but some higher-intent details still need stronger reinforcement.",
    uncertainties: [
      crawl.facts.pagesWithComparisonLanguage ? null : "Comparison or alternatives language is still limited.",
      crawl.facts.pagesWithFaqBlocks ? null : "Buyer-question coverage is still thin.",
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
        return [key, { key, label: String(record.label || "").trim(), score, status: statusFromScore(score), detail: String(record.detail || "No detail provided.").trim() }] as const;
      })
      .filter(Boolean) as Array<readonly [string, SignalScore]>,
  );
  return fallback.map((signal) => {
    const override = byKey.get(signal.key);
    return override ? { ...signal, label: override.label || signal.label, score: override.score, status: statusFromScore(override.score), detail: override.detail } : signal;
  });
}

function buildBaseReport(crawl: CrawlResult, reportKind: ReportKind, reason?: string): VisibilityReport {
  const evidence = buildEvidence(crawl, reportKind);
  const snapshot = buildSnapshot(crawl, reportKind);
  const overall = clampScore(snapshot.reduce((sum, item) => sum + item.score, 0) / snapshot.length);
  const interpretation = fallbackInterpretation(crawl, evidence, reportKind);

  const blockers: string[] = [];
  const fixNow: Recommendation[] = [];
  const next: Recommendation[] = [];
  const later: Recommendation[] = [];
  const opportunities: CitationOpportunity[] = [];

  if (reportKind === "invalid") {
    blockers.push("The domain input was malformed or unsupported.");
    fixNow.push({ title: "Enter a clean domain", detail: "Use a domain like stripe.com or notion.so without malformed characters or broken path fragments.", impact: "Lets the app start a real crawl." });
    next.push({ title: "Try www and non-www if needed", detail: "The crawler already tries both, but start from the clean domain root.", impact: "Improves the chance of resolving the correct homepage." });
    later.push({ title: "Retry after cleaning the input", detail: "Once the domain is valid, rerun to generate a full or partial report.", impact: "Restores normal analysis flow." });
  } else if (reportKind === "blocked") {
    blockers.push("This site blocked lightweight crawl access from this environment.");
    blockers.push("The app could not access enough public HTML to produce a full visibility report.");
    fixNow.push({ title: "Try browser fallback or a less restricted environment", detail: "Some sites require rendered browser access or apply bot protection to lightweight fetches.", impact: "May recover enough public HTML for a fuller report." });
    fixNow.push({ title: "Rerun later if the site rate-limited this environment", detail: "Temporary blocking or anti-bot systems can cause access failures that may not persist.", impact: "May restore enough access for a better crawl." });
    next.push({ title: "Review how publicly accessible your key pages are", detail: "If public content is hard to access without heavy scripting or anti-bot friction, lightweight visibility analysis will stay limited.", impact: "Improves future crawl reliability and model support." });
    next.push({ title: "Expose plain-English product and FAQ content in server-rendered HTML where possible", detail: "This makes public-web signals easier to access for crawlers and answer systems alike.", impact: "Improves both crawl resilience and likely answer support." });
    later.push({ title: "Add structured data and public support pages", detail: "FAQPage, Product, Organization, and buyer-question pages can provide stronger public evidence once access is available.", impact: "Improves future confidence and explanation depth." });
  } else {
    if (!crawl.facts.pagesWithFaqBlocks && !crawl.facts.pagesWithDocsOrHelp) {
      blockers.push("LLMs have limited question-led support to work with, so your business is less likely to show up clearly in buyer questions.");
      fixNow.push({ title: "Add a plain-English FAQ or explainer hub", detail: "Answer the core buyer questions directly: what you do, who you are for, when to use you, and how implementation works.", impact: "Improves the chance of being surfaced and quoted more clearly in LLM answers." });
    }
    if (!crawl.facts.pagesWithComparisonLanguage) {
      blockers.push("Recommendation and alternatives prompts may skip you because the site does not give LLMs enough comparison framing.");
      fixNow.push({ title: "Create a comparison or alternatives page", detail: "Explain how your approach differs from adjacent alternatives, manual workflows, or common competitors.", impact: "Improves visibility in recommendation, shortlist, and alternative-seeking prompts." });
    }
    if (!crawl.facts.pagesWithUseCaseLanguage) {
      blockers.push("The site does not consistently say who the business is for or when to use it, which makes answers more vague.");
      fixNow.push({ title: "Add a plain-English 'who it is for' and 'what it does' section", detail: "Make the homepage and key product pages state the audience, job to be done, and core use case in direct language.", impact: "Improves how clearly the business is described when it does surface." });
    }
    if (!crawl.facts.pagesWithPricingLanguage) {
      next.push({ title: "Add pricing or commercial context", detail: "Even if full pricing is gated, explain packaging logic, plan shape, or what drives cost and buying motion.", impact: "Strengthens buyer-intent answers where prospects ask what to consider or when to buy." });
    }
    if (!crawl.facts.pagesWithProofSignals) {
      next.push({ title: "Add stronger proof and outcome evidence", detail: "Show customers, results, metrics, testimonials, and implementation examples near your core claims.", impact: "Raises trust and gives LLMs stronger support for recommendation-style answers." });
    }
    if (!crawl.facts.pagesWithStructuredData) {
      later.push({ title: "Add lightweight structured data", detail: "Use Organization, Product, FAQPage, and Breadcrumb schema where it naturally fits.", impact: "Improves machine readability and reinforces business identity." });
    }
    later.push({ title: "Turn feature pages into answerable pages", detail: "Rewrite them around specific workflows, buyer questions, outcomes, and evidence rather than broad feature language.", impact: "Makes deeper pages more reusable in LLM answers." });
  }

  opportunities.push(
    { title: "FAQ hub", detail: "Cover buyer questions, objections, pricing basics, and implementation in short, direct language.", reason: "Question-led pages are easy for LLMs to quote, compress, and reuse in answers." },
    { title: "Comparison pages", detail: "Explain alternatives, category distinctions, and who should choose this approach.", reason: "Comparison content maps directly to recommendation and shortlist prompts." },
    { title: "Implementation page", detail: "Document setup, rollout, integrations, and time-to-value in concrete terms.", reason: "Implementation clarity improves higher-intent visibility and shortlisting confidence." },
    { title: "Use-case pages", detail: "Create pages for the main workflows, teams, and outcomes you support.", reason: "Use-case pages make buyer fit easier to infer and describe clearly." },
  );

  if (!blockers.length) blockers.push("The business is reasonably understandable, but the strongest support still clusters around a few pages instead of forming a broad answer-ready surface.");

  const sourceNote = reportKind === "blocked"
    ? "This site blocked or heavily limited lightweight crawl access. The report shows only the signals that were honestly reachable from this environment."
    : reportKind === "limited"
      ? "This report is based on partial public-web evidence because the site was thin, JS-heavy, partially inaccessible, or otherwise limited from this environment."
      : reportKind === "invalid"
        ? "This run could not start because the domain input was malformed or unsupported."
        : reason
          ? "This run used deterministic public-web evidence and heuristic scoring because Gemini was unavailable. It estimates likely LLM answer visibility, not direct reads from closed AI platforms."
          : "This report estimates likely LLM answer visibility from accessible public-web evidence. It does not claim direct reads from closed AI platforms.";

  return {
    domain: crawl.domain,
    analyzedAt: new Date().toISOString(),
    reportKind,
    sourceNoteTitle: reportKind === "blocked" ? "Blocked site" : reportKind === "limited" ? "Limited evidence" : reportKind === "invalid" ? "Invalid domain" : "Source note",
    sourceNote,
    accessibilityCaveat: reportKind === "blocked" ? "We could not access enough public HTML from this environment to produce a full visibility report." : reportKind === "limited" ? "The crawl succeeded only partially, so confidence is lower than a full report." : undefined,
    summary: {
      score: overall,
      verdict: deriveVerdict(overall, reportKind),
      explanation: reportKind === "blocked"
        ? crawl.primaryFailure?.message || "The homepage and/or key pages were blocked from lightweight access."
        : reportKind === "limited"
          ? crawl.primaryFailure?.message || evidence.summary
          : reportKind === "invalid"
            ? crawl.primaryFailure?.message || "Enter a valid domain to analyze."
            : snapshot.find((item) => item.key === "llmVisibilityLikelihood")?.detail || evidence.summary,
      whatThisMeans: deriveWhatThisMeans(overall, evidence, reportKind),
    },
    snapshot,
    interpretation,
    likelyAnswers: buildFallbackLikelyAnswers(crawl, interpretation, reportKind),
    evidence,
    blockers: blockers.slice(0, 6),
    recommendations: {
      fixNow: fixNow.slice(0, 4),
      next: (next.length ? next : [{ title: "Tighten your homepage business framing", detail: "Make your title, hero, and top-of-page copy state exactly what the business does, who it is for, and when to use it.", impact: "Improves the chance of clearer category and buyer-intent visibility." }]).slice(0, 4),
      later: later.slice(0, 3),
    },
    opportunities: opportunities.slice(0, 6),
    competitors: [],
    pagesAnalyzed: crawl.pages.map((page) => ({ url: page.url, title: page.title || page.h1 || capitalize(page.pageType), pageType: page.pageType })),
    crawlSummary: crawl.summary,
    crawlStatus: crawl.status,
    fetchAttempts: crawl.fetchAttempts,
    primaryFailure: crawl.primaryFailure,
    browserFallback: crawl.browserFallback,
    methodology: [
      "Tried lightweight homepage fetch across protocol and www/non-www candidates.",
      "Used browser-like headers and limited retries for retryable failures.",
      "Attempted browser fallback only when lightweight access was blocked, thin, or likely JS-heavy.",
      "Checked robots.txt and sitemap.xml when accessible.",
      "Extracted metadata, headings, internal navigation, schema, FAQ blocks, pricing, comparison, workflow, proof, and trust signals when available.",
      "Estimated likely LLM answer visibility from public-web evidence, without claiming direct reads from closed AI systems.",
    ],
    analysisMode: "fallback",
    reportMode: crawl.nextBestMode,
    comparison: null,
  };
}

function normalizeGeminiReport(raw: unknown, crawl: CrawlResult, fallback: VisibilityReport): VisibilityReport {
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
    sourceNote: "Based on accessible public pages, crawl-derived evidence, and Gemini synthesis. It estimates likely LLM answer visibility and simulated answer patterns, not direct reads from closed AI-answer platforms.",
    summary: {
      score: overall,
      verdict: String(summaryRecord?.verdict || fallback.summary.verdict).trim(),
      explanation: String(summaryRecord?.explanation || fallback.summary.explanation).trim(),
      whatThisMeans: String(summaryRecord?.whatThisMeans || fallback.summary.whatThisMeans).trim(),
    },
    snapshot,
    interpretation: {
      company: normalizeInterpretationField(interpretationRecord?.company, fallback.interpretation.company),
      audience: normalizeInterpretationField(interpretationRecord?.audience, fallback.interpretation.audience),
      offering: normalizeInterpretationField(interpretationRecord?.offering, fallback.interpretation.offering),
      confidenceSummary: String(interpretationRecord?.confidenceSummary || fallback.interpretation.confidenceSummary).trim(),
      uncertainties: safeArray(interpretationRecord?.uncertainties).slice(0, 4).length ? safeArray(interpretationRecord?.uncertainties).slice(0, 4) : fallback.interpretation.uncertainties,
    },
    likelyAnswers: normalizeLikelyAnswers(record.likelyAnswers, fallback.likelyAnswers).slice(0, 4),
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

async function emitProgress(onProgress: ((event: ProgressEvent) => void | Promise<void>) | undefined, event: ProgressEvent) {
  await onProgress?.(event);
}

async function generateGeminiReport(crawl: CrawlResult, fallback: VisibilityReport, onProgress?: (event: ProgressEvent) => void | Promise<void>): Promise<VisibilityReport> {
  if (!process.env.GEMINI_API_KEY) return fallback;
  await emitProgress(onProgress, { stage: "synthesizing-report", message: "Generating your likely LLM visibility report and answer patterns." });
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = `You are generating a premium business-facing LLM answer visibility report for a company website.

Rules:
- Be honest. Do not claim direct access to closed AI systems.
- Base your judgment only on the crawl evidence below.
- Frame the product around: Do I show up? How do I show up? How do I improve?
- Keep language concise, clear, and business-legible.
- Snapshot scores must be integers from 0 to 100.
- Interpretation fields must be grounded in evidence snippets from the crawl.
- likelyAnswers must be explicitly inferred, simulated answer patterns, not direct captures.
- If access was limited, blocked, or partial, keep that limitation explicit in the language.
- Recommendations should clearly improve surfacing likelihood, description clarity, or relevance to audience questions.

Crawl status: ${crawl.status}
Primary failure: ${crawl.primaryFailure ? `${crawl.primaryFailure.type} - ${crawl.primaryFailure.message}` : "None"}
Browser fallback attempted: ${crawl.browserFallback.attempted}
Browser fallback succeeded: ${crawl.browserFallback.succeeded}

Fallback report basis:
${JSON.stringify(fallback, null, 2)}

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
  if (!text) throw new Error("Gemini returned an empty response.");
  return normalizeGeminiReport(JSON.parse(text), crawl, fallback);
}

export async function analyzeDomain(input: string, onProgress?: (event: ProgressEvent) => void | Promise<void>): Promise<VisibilityReport> {
  const crawl = await crawlDomain(input, onProgress);
  const reportKind: ReportKind = crawl.status === "invalid_input" ? "invalid" : crawl.status === "blocked" ? "blocked" : crawl.status === "partial" ? (crawl.nextBestMode === "partial_report" ? "partial" : "limited") : crawl.status === "inaccessible" ? "blocked" : "full";

  let report = buildBaseReport(crawl, reportKind);

  if (reportKind === "full" || reportKind === "limited") {
    try {
      report = await generateGeminiReport(crawl, report, onProgress);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown Gemini error";
      report = buildBaseReport(crawl, reportKind, reason);
    }
  }

  const persistence = getPersistenceAvailability();
  const canCompare = persistence.enabled && (report.reportKind === "full" || (report.reportKind === "limited" && crawl.summary.pagesAnalyzed >= 2));
  if (canCompare) {
    await emitProgress(onProgress, { stage: "loading-history", message: "Checking for a previous run so we can compare likely LLM visibility changes." });
    try {
      const previous = await loadLatestSnapshot(report.domain);
      report.comparison = previous && (previous.reportKind === "full" || previous.reportKind === "partial" || previous.reportKind === "limited")
        ? compareWithPrevious(previous, report)
        : null;
    } catch {
      report.comparison = null;
      report.methodology = [...report.methodology, "History compare was skipped because local snapshot storage was unavailable."];
    }
  } else {
    report.comparison = null;
    if (!persistence.enabled && persistence.reason) {
      report.methodology = [...report.methodology, persistence.reason];
    }
  }

  const canSaveSnapshot = persistence.enabled && (report.reportKind === "full" || report.reportKind === "partial" || (report.reportKind === "limited" && crawl.summary.pagesAnalyzed >= 1));
  if (canSaveSnapshot) {
    await emitProgress(onProgress, { stage: "saving-snapshot", message: "Saving this run so future reruns can compare likely LLM visibility changes." });
    try {
      await saveSnapshot(report);
    } catch {
      report.methodology = [...report.methodology, "This run completed without saving local compare history."];
    }
  }

  await emitProgress(onProgress, { stage: "complete", message: "Report complete." });
  return report;
}
