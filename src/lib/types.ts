export type ScoreStatus = "strong" | "mixed" | "weak";
export type Confidence = "High" | "Medium" | "Low";
export type SignalPresence = "present" | "mixed" | "absent";
export type CrawlResourceStatus = "found" | "not_found" | "blocked" | "unknown";
export type AnalysisMode = "gemini" | "fallback";
export type CrawlStatus = "success" | "partial" | "blocked" | "inaccessible" | "invalid_input";
export type ReportKind = "full" | "partial" | "blocked" | "limited" | "invalid";
export type ReportMode = "normal_report" | "partial_report" | "blocked_site_report" | "limited_evidence_report" | "invalid_domain_report";
export type FetchFailureType =
  | "blocked_403"
  | "unauthorized_401"
  | "rate_limited_429"
  | "not_found_404"
  | "timeout"
  | "redirect_loop"
  | "dns_failure"
  | "tls_failure"
  | "connection_failure"
  | "empty_html"
  | "js_heavy_or_thin_html"
  | "unknown_fetch_error";
export type ProgressStage =
  | "validating-domain"
  | "fetching-homepage"
  | "checking-robots"
  | "checking-sitemap"
  | "discovering-pages"
  | "crawling-pages"
  | "extracting-evidence"
  | "browser-fallback"
  | "synthesizing-report"
  | "loading-history"
  | "saving-snapshot"
  | "complete";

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
  evidence: string[];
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

export interface LikelyAnswer {
  key: string;
  label: string;
  answer: string;
  confidence: Confidence;
  why: string;
  evidence: string[];
}

export interface LinkReference {
  label: string;
  url: string;
}

export interface FaqBlock {
  question: string;
  answer: string;
}

export interface EvidenceSnippet {
  label: string;
  snippet: string;
  pageUrl: string;
  pageTitle: string;
}

export interface PageDigest {
  url: string;
  normalizedUrl: string;
  canonicalUrl: string | null;
  title: string;
  description: string;
  pageType: string;
  h1: string;
  headings: string[];
  h2s: string[];
  h3s: string[];
  bodyText: string;
  evidenceSnippet: string;
  navigationLabels: string[];
  footerLinks: LinkReference[];
  internalLinks: LinkReference[];
  faqBlocks: FaqBlock[];
  pricingSignals: string[];
  comparisonSignals: string[];
  useCaseSignals: string[];
  workflowSignals: string[];
  proofSignals: string[];
  trustSignals: string[];
  integrationSignals: string[];
  contactSignals: string[];
  companyIdentitySignals: string[];
  schemaTypes: string[];
  repeatedPhrases: string[];
  robotsMeta: string | null;
  linkCount: number;
  jsonLdCount: number;
}

export interface FetchFailure {
  type: FetchFailureType;
  message: string;
  statusCode?: number | null;
  retryable: boolean;
  browserFallbackMayHelp: boolean;
  partialReportingPossible: boolean;
}

export interface BrowserFallbackState {
  attempted: boolean;
  available: boolean;
  succeeded: boolean;
  html?: string | null;
  finalUrl?: string | null;
  notes: string[];
  failure?: FetchFailure | null;
}

export interface FetchAttempt {
  url: string;
  ok: boolean;
  finalUrl?: string | null;
  statusCode?: number | null;
  contentType?: string | null;
  failure?: FetchFailure;
  notes?: string[];
}

export type BrowserFallbackResult = BrowserFallbackState;

export interface CrawlFacts {
  totalWords: number;
  pagesWithPricingLanguage: number;
  pagesWithFaqBlocks: number;
  pagesWithDocsOrHelp: number;
  pagesWithComparisonLanguage: number;
  pagesWithUseCaseLanguage: number;
  pagesWithWorkflowLanguage: number;
  pagesWithProofSignals: number;
  pagesWithTrustSignals: number;
  pagesWithIntegrationSignals: number;
  pagesWithCompanyIdentity: number;
  pagesWithStructuredData: number;
  pagesWithCanonical: number;
  pagesWithNoindex: number;
  pricingLanguageCount: number;
  faqCount: number;
  comparisonMentions: number;
  useCaseMentions: number;
  workflowMentions: number;
  proofMentions: number;
  trustMentions: number;
  integrationMentions: number;
  navLabelCount: number;
  footerLinkCount: number;
  pageTypeCounts: Record<string, number>;
  repeatedCategoryPhrases: string[];
  repeatedAudiencePhrases: string[];
  repeatedProductPhrases: string[];
  sitemapStatus: CrawlResourceStatus;
  robotsStatus: CrawlResourceStatus;
}

export interface CrawlSummary {
  pagesDiscovered: number;
  pagesSelected: number;
  pagesAnalyzed: number;
  pagesSkipped: number;
  skippedPages: Array<{
    url: string;
    reason: string;
  }>;
  crawlConstraints: string[];
  sitemapStatus: CrawlResourceStatus;
  robotsStatus: CrawlResourceStatus;
  sitemapUrl: string | null;
  robotsUrl: string | null;
  pageTypesFound: string[];
  structuredDataDetected: boolean;
}

export interface CrawlResult {
  input: string;
  domain: string;
  origin: string | null;
  homepageUrl: string | null;
  status: CrawlStatus;
  pages: PageDigest[];
  facts: CrawlFacts;
  summary: CrawlSummary;
  notes: string[];
  attemptedHomepageCandidates: string[];
  fetchAttempts: FetchAttempt[];
  primaryFailure: FetchFailure | null;
  browserFallback: BrowserFallbackResult;
  nextBestMode: ReportMode;
}

export interface EvidenceObservation {
  key: string;
  label: string;
  status: SignalPresence;
  finding: string;
  details: string[];
  supportingPages: Array<{
    url: string;
    title: string;
    pageType: string;
  }>;
}

export interface EvidenceSection {
  summary: string;
  strongestPages: Array<{
    url: string;
    title: string;
    pageType: string;
    reason: string;
  }>;
  snippets: EvidenceSnippet[];
  observedSignals: EvidenceObservation[];
  missingSignals: string[];
  pageTypeBreakdown: Array<{
    type: string;
    count: number;
  }>;
}

export interface ComparisonDelta {
  key: string;
  label: string;
  previous: number;
  current: number;
  delta: number;
}

export interface ComparisonSummary {
  previousRunAt: string;
  previousScore: number;
  currentScore: number;
  scoreDelta: number;
  snapshotChanges: ComparisonDelta[];
  resolvedBlockers: string[];
  newBlockers: string[];
  observedChanges: string[];
  likelyImpact: string[];
  recommendationShift: string[];
}

export interface VisibilityReport {
  domain: string;
  analyzedAt: string;
  reportKind: ReportKind;
  sourceNote: string;
  sourceNoteTitle?: string;
  accessibilityCaveat?: string;
  reportMode?: ReportMode;
  summary: {
    score: number;
    verdict: string;
    explanation: string;
    whatThisMeans: string;
  };
  snapshot: SignalScore[];
  interpretation: {
    company: InterpretationField;
    audience: InterpretationField;
    offering: InterpretationField;
    confidenceSummary: string;
    uncertainties: string[];
  };
  likelyAnswers: LikelyAnswer[];
  evidence: EvidenceSection;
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
  crawlSummary: CrawlSummary;
  crawlStatus: CrawlStatus;
  fetchAttempts: FetchAttempt[];
  primaryFailure: FetchFailure | null;
  browserFallback: BrowserFallbackResult;
  methodology: string[];
  analysisMode: AnalysisMode;
  comparison?: ComparisonSummary | null;
}

export interface SnapshotRecord {
  version: number;
  domain: string;
  analyzedAt: string;
  summaryScore: number;
  snapshot: SignalScore[];
  blockers: string[];
  recommendations: VisibilityReport["recommendations"];
  evidenceSummary: {
    summary: string;
    missingSignals: string[];
    observedSignals: Array<{
      key: string;
      finding: string;
      status: SignalPresence;
    }>;
  };
  crawlSummary: CrawlSummary;
  crawlStatus: CrawlStatus;
  reportKind: ReportKind;
}

export interface ProgressEvent {
  stage: ProgressStage;
  message: string;
}
