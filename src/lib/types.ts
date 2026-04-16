export type ScoreStatus = "strong" | "mixed" | "weak";
export type Confidence = "High" | "Medium" | "Low";

export interface SignalScore {
  key: string;
  label: string;
  score: number;
  status: ScoreStatus;
  detail: string;
}

export interface InterpretationField {
  value: string;
  confidence: Confidence;
  note: string;
}

export interface Recommendation {
  title: string;
  detail: string;
  impact: string;
}

export interface CitationOpportunity {
  title: string;
  detail: string;
  reason: string;
}

export interface PageDigest {
  url: string;
  title: string;
  description: string;
  pageType: string;
  h1: string;
  headings: string[];
  bodyText: string;
  linkCount: number;
  jsonLdCount: number;
}

export interface CrawlFacts {
  hasPricingPage: boolean;
  hasAboutPage: boolean;
  hasDocsOrFaq: boolean;
  hasBlogOrResources: boolean;
  hasUseCaseLanguage: boolean;
  hasProofSignals: boolean;
  hasStructuredData: boolean;
  hasComparisonSignals: boolean;
  hasTrustSignals: boolean;
  totalWords: number;
}

export interface CrawlResult {
  input: string;
  domain: string;
  origin: string;
  homepageUrl: string;
  pages: PageDigest[];
  facts: CrawlFacts;
  notes: string[];
}

export interface VisibilityReport {
  domain: string;
  analyzedAt: string;
  sourceNote: string;
  summary: {
    score: number;
    verdict: string;
    explanation: string;
  };
  snapshot: SignalScore[];
  interpretation: {
    company: InterpretationField;
    audience: InterpretationField;
    offering: InterpretationField;
    confidenceSummary: string;
    uncertainties: string[];
  };
  blockers: string[];
  recommendations: {
    fixNow: Recommendation[];
    next: Recommendation[];
    later: Recommendation[];
  };
  opportunities: CitationOpportunity[];
  competitors?: string[];
  pagesAnalyzed: Array<{
    url: string;
    title: string;
    pageType: string;
  }>;
  methodology: string[];
  analysisMode: "gemini" | "fallback";
}
