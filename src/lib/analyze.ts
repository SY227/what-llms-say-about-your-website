import { GoogleGenAI } from "@google/genai";

import { crawlDomain, formatCrawlForPrompt } from "@/lib/crawl";
import type {
  CitationOpportunity,
  CrawlResult,
  InterpretationField,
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

const reportSchema = {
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
      required: ["score", "verdict", "explanation"],
      properties: {
        score: { type: "number" },
        verdict: { type: "string" },
        explanation: { type: "string" },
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
          required: ["value", "confidence", "note"],
          properties: {
            value: { type: "string" },
            confidence: { type: "string", enum: ["High", "Medium", "Low"] },
            note: { type: "string" },
          },
        },
        audience: {
          type: "object",
          additionalProperties: false,
          required: ["value", "confidence", "note"],
          properties: {
            value: { type: "string" },
            confidence: { type: "string", enum: ["High", "Medium", "Low"] },
            note: { type: "string" },
          },
        },
        offering: {
          type: "object",
          additionalProperties: false,
          required: ["value", "confidence", "note"],
          properties: {
            value: { type: "string" },
            confidence: { type: "string", enum: ["High", "Medium", "Low"] },
            note: { type: "string" },
          },
        },
        confidenceSummary: { type: "string" },
        uncertainties: {
          type: "array",
          maxItems: 4,
          items: { type: "string" },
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

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function safeArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter(Boolean)
    : [];
}

function normalizeRecommendationList(value: unknown, fallback: Recommendation[]): Recommendation[] {
  if (!Array.isArray(value)) {
    return fallback;
  }

  const normalized = value
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as Record<string, unknown>;
      return {
        title: String(candidate.title || "").trim(),
        detail: String(candidate.detail || "").trim(),
        impact: String(candidate.impact || "").trim(),
      };
    })
    .filter((item): item is Recommendation => Boolean(item?.title && item.detail && item.impact));

  return normalized.length ? normalized : fallback;
}

function normalizeOpportunityList(value: unknown, fallback: CitationOpportunity[]): CitationOpportunity[] {
  if (!Array.isArray(value)) {
    return fallback;
  }

  const normalized = value
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as Record<string, unknown>;
      return {
        title: String(candidate.title || "").trim(),
        detail: String(candidate.detail || "").trim(),
        reason: String(candidate.reason || "").trim(),
      };
    })
    .filter((item): item is CitationOpportunity => Boolean(item?.title && item.detail && item.reason));

  return normalized.length ? normalized : fallback;
}

function normalizeInterpretationField(value: unknown, fallback: InterpretationField): InterpretationField {
  if (!value || typeof value !== "object") {
    return fallback;
  }

  const candidate = value as Record<string, unknown>;
  const confidence = String(candidate.confidence || fallback.confidence);

  return {
    value: String(candidate.value || fallback.value).trim(),
    confidence: ["High", "Medium", "Low"].includes(confidence)
      ? (confidence as InterpretationField["confidence"])
      : fallback.confidence,
    note: String(candidate.note || fallback.note).trim(),
  };
}

function getFallbackSnapshot(crawl: CrawlResult): SignalScore[] {
  const facts = crawl.facts;
  const pages = crawl.pages;

  const homepage = pages[0];
  const titleDescriptionLength = `${homepage?.title || ""} ${homepage?.description || ""}`.trim().length;
  const hasHomepageH1 = Boolean(homepage?.h1);

  const base = {
    brandClarity: clampScore((hasHomepageH1 ? 30 : 20) + (titleDescriptionLength > 70 ? 25 : 15) + (facts.totalWords > 700 ? 18 : 10)),
    categoryClarity: clampScore((/for |platform|software|tool|service|automation|api|infrastructure|workspace|payments/i.test(`${homepage?.title} ${homepage?.description} ${homepage?.bodyText}`) ? 64 : 44) + (facts.hasAboutPage ? 8 : 0)),
    productClarity: clampScore((pages.some((page) => page.pageType === "product") ? 72 : 52) + (facts.hasUseCaseLanguage ? 10 : -4)),
    icpClarity: clampScore((facts.hasUseCaseLanguage ? 66 : 46) + (/teams|developers|finance|sales|ops|marketers|founders/i.test(crawl.pages.map((page) => page.bodyText).join(" ")) ? 8 : 0)),
    citationReadiness: clampScore(42 + (facts.hasDocsOrFaq ? 15 : 0) + (facts.hasPricingPage ? 10 : 0) + (facts.hasComparisonSignals ? 8 : 0) + (facts.hasProofSignals ? 6 : 0)),
    contentStructure: clampScore(50 + (facts.hasAboutPage ? 8 : 0) + (facts.hasDocsOrFaq ? 12 : 0) + (facts.totalWords > 1200 ? 8 : 0) + (facts.hasBlogOrResources ? 5 : 0)),
    trustSignals: clampScore(40 + (facts.hasTrustSignals ? 16 : 0) + (facts.hasProofSignals ? 14 : 0) + (facts.hasStructuredData ? 8 : 0)),
    answerFriendliness: clampScore(48 + (facts.hasDocsOrFaq ? 12 : 0) + (facts.hasUseCaseLanguage ? 10 : 0) + (facts.hasComparisonSignals ? 8 : 0) + (facts.hasPricingPage ? 6 : 0)),
  };

  return SNAPSHOT_KEYS.map(([key, label]) => ({
    key,
    label,
    score: base[key],
    status: statusFromScore(base[key]),
    detail:
      key === "citationReadiness"
        ? facts.hasDocsOrFaq
          ? "There is at least one deeper explanatory page a model can lean on."
          : "The site needs clearer FAQ, docs, or structured explainer content."
        : key === "trustSignals"
          ? facts.hasProofSignals || facts.hasTrustSignals
            ? "Some proof or trust cues are present in the accessible pages."
            : "Proof points, customer evidence, or trust markers are thin."
          : key === "contentStructure"
            ? pages.length >= 4
              ? "The site exposes multiple useful page types for summarization."
              : "The crawl found a narrow set of pages, which limits coverage."
            : `Current signal based on the public pages we could access for ${crawl.domain}.`,
  }));
}

function deriveVerdict(score: number): string {
  if (score >= 82) return "Clear, credible, and fairly citation-ready.";
  if (score >= 68) return "Understandable, but not yet consistently citation-ready.";
  if (score >= 55) return "Promising, but too ambiguous for dependable AI visibility.";
  return "Hard to interpret quickly, which likely hurts citation likelihood.";
}

function inferBrandName(crawl: CrawlResult): string {
  const title = crawl.pages[0]?.title || "";
  const beforeDivider = title.split(/[|\-–:]/)[0]?.trim();
  if (beforeDivider && beforeDivider.length < 40) {
    return beforeDivider;
  }

  return crawl.domain.split(".")[0].replace(/[-_]/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function buildFallbackReport(crawl: CrawlResult, reason?: string): VisibilityReport {
  const snapshot = getFallbackSnapshot(crawl);
  const overall = clampScore(snapshot.reduce((sum, item) => sum + item.score, 0) / snapshot.length);
  const blockers: string[] = [];
  const fixNow: Recommendation[] = [];
  const next: Recommendation[] = [];
  const later: Recommendation[] = [];
  const opportunities: CitationOpportunity[] = [];

  if (!crawl.facts.hasDocsOrFaq) {
    blockers.push("There is no clearly accessible FAQ, docs, or explainer surface for answer engines to cite.");
    fixNow.push({
      title: "Publish a concise FAQ or explainer hub",
      detail: "Answer the buyer-intent questions a model would need to summarize your product accurately.",
      impact: "Gives answer engines structured material to cite instead of guessing from homepage copy.",
    });
    opportunities.push({
      title: "FAQ hub",
      detail: "Create a short question-led page covering what it is, who it is for, pricing basics, and implementation.",
      reason: "FAQ content is easy for models to quote and compress into direct answers.",
    });
  }

  if (!crawl.facts.hasPricingPage) {
    blockers.push("Pricing or packaging is not obvious in the accessible pages, which weakens buyer-intent usefulness.");
    fixNow.push({
      title: "Add a pricing explainer",
      detail: "Even if you do not show full pricing, explain plans, packaging logic, and who each plan fits.",
      impact: "Improves visibility in intent-rich comparisons and budget-related answers.",
    });
    opportunities.push({
      title: "Pricing explainer",
      detail: "Spell out plan structure, contract model, and what drives cost.",
      reason: "Answer engines often need grounded pricing context to cite a vendor confidently.",
    });
  }

  if (!crawl.facts.hasUseCaseLanguage) {
    blockers.push("The site does not make target users or core use cases obvious enough on first read.");
    fixNow.push({
      title: "State who the product is for above the fold",
      detail: "Add one plain sentence naming the buyer, team, or workflow you serve best.",
      impact: "Reduces ambiguity in model interpretation and improves category matching.",
    });
  }

  if (!crawl.facts.hasProofSignals) {
    blockers.push("Proof signals are light, so claims may feel less citable or trustworthy.");
    next.push({
      title: "Add proof-rich evidence blocks",
      detail: "Feature customers, metrics, outcomes, or implementation examples near core value claims.",
      impact: "Raises trust and gives models stronger factual anchors.",
    });
  }

  if (!crawl.facts.hasComparisonSignals) {
    next.push({
      title: "Create comparison-oriented content",
      detail: "Publish pages that compare your approach to alternatives, status quo workflows, or adjacent categories.",
      impact: "Improves chances of appearing in evaluation and vendor-comparison answers.",
    });
    opportunities.push({
      title: "Comparison pages",
      detail: "Build pages for alternatives, versus comparisons, or category distinctions.",
      reason: "Comparison content maps naturally to how buyers ask AI systems for recommendations.",
    });
  }

  if (!crawl.facts.hasStructuredData) {
    later.push({
      title: "Add lightweight structured data",
      detail: "Use Organization, Product, FAQPage, and Breadcrumb schema where appropriate.",
      impact: "Reinforces entity clarity and improves machine readability.",
    });
  }

  if (!crawl.facts.hasAboutPage) {
    next.push({
      title: "Tighten your about / company story",
      detail: "Explain what the company is, how it is different, and why it should be trusted in one clean page.",
      impact: "Strengthens entity understanding beyond headline marketing copy.",
    });
  }

  later.push({
    title: "Turn feature pages into citation-ready pages",
    detail: "Rewrite product pages around jobs, workflows, and measurable outcomes, not just feature lists.",
    impact: "Makes deep pages easier to summarize and more useful for buyer-intent answers.",
  });

  opportunities.push({
    title: "Use-case pages",
    detail: "Create pages for the top workflows, teams, or outcomes the product enables.",
    reason: "Specific workflow content is easier for models to classify and cite than general marketing copy.",
  });
  opportunities.push({
    title: "Implementation page",
    detail: "Explain setup time, integrations, rollout model, and what adoption looks like.",
    reason: "Implementation clarity helps with high-intent questions and vendor shortlisting.",
  });

  if (!blockers.length) {
    blockers.push("The site is reasonably understandable, but deeper citation-oriented pages could still be sharper and easier to quote.");
  }

  const topUpRecommendations = (
    list: Recommendation[],
    additions: Recommendation[],
    minItems: number,
  ) => {
    for (const addition of additions) {
      if (list.length >= minItems) {
        break;
      }

      if (!list.some((item) => item.title === addition.title)) {
        list.push(addition);
      }
    }
  };

  topUpRecommendations(
    fixNow,
    [
      {
        title: "Clarify the category in plain English",
        detail: "Add one direct sentence that states the category, product, and primary use case without marketing shorthand.",
        impact: "Makes first-pass model interpretation more reliable.",
      },
      {
        title: "Add a stronger 'what we do' block",
        detail: "Place a crisp explainer above the fold that says what the company does, for whom, and why it matters.",
        impact: "Improves homepage summarization and citation confidence.",
      },
    ],
    2,
  );

  topUpRecommendations(
    next,
    [
      {
        title: "Add richer workflow examples",
        detail: "Show concrete before-and-after workflows or implementation examples on product pages.",
        impact: "Gives models clearer operational language to reuse.",
      },
      {
        title: "Tighten page metadata",
        detail: "Rewrite titles and descriptions to reinforce category, audience, and use-case language consistently.",
        impact: "Improves interpretability across shallow crawls and previews.",
      },
    ],
    2,
  );

  topUpRecommendations(
    later,
    [
      {
        title: "Build an answer-engine content layer",
        detail: "Over time, add glossary, comparison, and workflow pages that directly answer recurring buyer questions.",
        impact: "Creates a stronger citation footprint across more query types.",
      },
    ],
    2,
  );

  const opportunityPool: CitationOpportunity[] = [
    {
      title: "Glossary or concept page",
      detail: "Define the core category, concepts, and terms buyers need to understand your product.",
      reason: "Terminology pages help models anchor category meaning and vendor fit.",
    },
    {
      title: "ROI or outcomes page",
      detail: "Show the measurable business value, time savings, or revenue impact your product can create.",
      reason: "Outcome-based pages strengthen proof and answer higher-intent evaluation queries.",
    },
  ];

  for (const opportunity of opportunityPool) {
    if (opportunities.length >= 4) {
      break;
    }

    if (!opportunities.some((item) => item.title === opportunity.title)) {
      opportunities.push(opportunity);
    }
  }

  const brand = inferBrandName(crawl);
  const fallbackSummary = reason
    ? `Gemini was unavailable, so this version uses deterministic crawl signals from the public pages we could access.`
    : `This prototype inferred the report from accessible public pages without direct queries to closed answer engines.`;

  const bodyPreview = crawl.pages.map((page) => page.bodyText).join(" ");
  const audienceGuess = /developers|engineering|api/i.test(bodyPreview)
    ? "Technical teams and developers"
    : /finance|treasury|cfo/i.test(bodyPreview)
      ? "Finance teams and decision-makers"
      : /sales|marketing|revenue/i.test(bodyPreview)
        ? "Commercial teams"
        : "The target audience is not stated crisply enough yet";

  return {
    domain: crawl.domain,
    analyzedAt: new Date().toISOString(),
    sourceNote: fallbackSummary,
    summary: {
      score: overall,
      verdict: deriveVerdict(overall),
      explanation: snapshot.find((item) => item.key === "citationReadiness")?.detail || fallbackSummary,
    },
    snapshot,
    interpretation: {
      company: {
        value: `${brand} appears to be a business with a public web presence, but the exact category needs clearer language.`,
        confidence: "Medium",
        note: "This is based on accessible headlines, metadata, and the pages we could crawl.",
      },
      audience: {
        value: audienceGuess,
        confidence: audienceGuess.includes("not stated") ? "Low" : "Medium",
        note: "Sharper audience language would improve interpretation confidence.",
      },
      offering: {
        value: crawl.pages[0]?.description || crawl.pages[0]?.h1 || "The primary product or service is not immediately obvious.",
        confidence: crawl.pages[0]?.description || crawl.pages[0]?.h1 ? "Medium" : "Low",
        note: "Models rely heavily on homepage clarity when they cannot infer your offering from structured content.",
      },
      confidenceSummary:
        "The site is inferable at a high level, but confidence drops when we look for explicit category, audience, and citation-oriented depth.",
      uncertainties: [
        "Exact category language is not consistently reinforced across accessible pages.",
        "The clearest buyer-intent source pages are limited or missing.",
        ...(reason ? ["Gemini output was unavailable for this run, so recommendations are heuristic-backed."] : []),
      ].slice(0, 4),
    },
    blockers: Array.from(new Set(blockers)).slice(0, 6),
    recommendations: {
      fixNow: fixNow.slice(0, 4),
      next: next.slice(0, 4),
      later: later.slice(0, 3),
    },
    opportunities: opportunities.slice(0, 6),
    competitors: [],
    pagesAnalyzed: crawl.pages.map((page) => ({
      url: page.url,
      title: page.title || capitalize(page.pageType),
      pageType: page.pageType,
    })),
    methodology: [
      "Fetched the homepage and a small set of high-value public pages.",
      "Extracted structure, metadata, headings, and explanatory copy.",
      "Scored answer-engine readiness from citation-oriented content signals.",
      "Did not claim direct reads from closed AI platforms.",
    ],
    analysisMode: "fallback",
  };
}

function coerceSnapshot(raw: unknown, fallback: SignalScore[]): SignalScore[] {
  if (!Array.isArray(raw)) {
    return fallback;
  }

  const byKey = new Map(
    raw
      .map((item) => {
        if (!item || typeof item !== "object") {
          return null;
        }

        const candidate = item as Record<string, unknown>;
        const key = String(candidate.key || "").trim();
        if (!key) {
          return null;
        }

        const score = clampScore(Number(candidate.score || 0));
        const detail = String(candidate.detail || "").trim() || "No detail provided.";
        const label = String(candidate.label || "").trim();

        return [key, { key, label, score, status: statusFromScore(score), detail }] as const;
      })
      .filter(Boolean) as Array<readonly [string, Omit<SignalScore, "label"> & { label: string }]>,
  );

  return fallback.map((item) => {
    const override = byKey.get(item.key);
    if (!override) {
      return item;
    }

    return {
      key: item.key,
      label: override.label || item.label,
      score: override.score,
      status: statusFromScore(override.score),
      detail: override.detail,
    };
  });
}

function normalizeGeminiReport(raw: unknown, crawl: CrawlResult): VisibilityReport {
  const fallback = buildFallbackReport(crawl);

  if (!raw || typeof raw !== "object") {
    return fallback;
  }

  const candidate = raw as Record<string, unknown>;
  const summary = candidate.summary as Record<string, unknown> | undefined;
  const interpretation = candidate.interpretation as Record<string, unknown> | undefined;
  const recommendations = candidate.recommendations as Record<string, unknown> | undefined;

  const snapshot = coerceSnapshot(candidate.snapshot, fallback.snapshot);
  const overallScore = clampScore(Number(summary?.score ?? snapshot.reduce((sum, item) => sum + item.score, 0) / snapshot.length));

  return {
    domain: crawl.domain,
    analyzedAt: new Date().toISOString(),
    sourceNote:
      "Based on accessible public pages and Gemini synthesis. This prototype does not directly query closed AI-answer platforms.",
    summary: {
      score: overallScore,
      verdict: String(summary?.verdict || deriveVerdict(overallScore)).trim(),
      explanation: String(summary?.explanation || fallback.summary.explanation).trim(),
    },
    snapshot,
    interpretation: {
      company: normalizeInterpretationField(interpretation?.company, fallback.interpretation.company),
      audience: normalizeInterpretationField(interpretation?.audience, fallback.interpretation.audience),
      offering: normalizeInterpretationField(interpretation?.offering, fallback.interpretation.offering),
      confidenceSummary: String(interpretation?.confidenceSummary || fallback.interpretation.confidenceSummary).trim(),
      uncertainties: safeArray(interpretation?.uncertainties).slice(0, 4).length
        ? safeArray(interpretation?.uncertainties).slice(0, 4)
        : fallback.interpretation.uncertainties,
    },
    blockers: safeArray(candidate.blockers).slice(0, 6).length
      ? safeArray(candidate.blockers).slice(0, 6)
      : fallback.blockers,
    recommendations: {
      fixNow: normalizeRecommendationList(recommendations?.fixNow, fallback.recommendations.fixNow).slice(0, 4),
      next: normalizeRecommendationList(recommendations?.next, fallback.recommendations.next).slice(0, 4),
      later: normalizeRecommendationList(recommendations?.later, fallback.recommendations.later).slice(0, 3),
    },
    opportunities: normalizeOpportunityList(candidate.opportunities, fallback.opportunities).slice(0, 6),
    competitors: safeArray(candidate.competitors).slice(0, 2),
    pagesAnalyzed: fallback.pagesAnalyzed,
    methodology: fallback.methodology,
    analysisMode: "gemini",
  };
}

async function generateGeminiReport(crawl: CrawlResult): Promise<VisibilityReport> {
  if (!process.env.GEMINI_API_KEY) {
    return buildFallbackReport(crawl, "Missing GEMINI_API_KEY.");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = `You are generating a polished AI visibility diagnostic for a product website.

Rules:
- Be honest. Do not claim direct access to closed AI systems.
- Base your judgment only on the crawl data below.
- Prefer concise, operator-grade language.
- Keep recommendations concrete and prioritized.
- Snapshot scores should be integers from 0 to 100.
- When confidence is weak, say so plainly.
- Competitors are optional and should only be included if strongly implied by the category.

Return JSON that matches the provided schema.

Crawl data:
${formatCrawlForPrompt(crawl)}`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: reportSchema,
      temperature: 0.35,
      topP: 0.9,
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return normalizeGeminiReport(JSON.parse(text), crawl);
}

export async function analyzeDomain(input: string): Promise<VisibilityReport> {
  const crawl = await crawlDomain(input);

  try {
    return await generateGeminiReport(crawl);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Unknown Gemini error";
    return buildFallbackReport(crawl, reason);
  }
}
