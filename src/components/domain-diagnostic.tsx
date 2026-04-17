"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileStack,
  Globe,
  MessageSquareQuote,
  ScanSearch,
  Search,
  ShieldCheck,
} from "lucide-react";

import type { CitationOpportunity, FetchAttempt, ProgressEvent, ProgressStage, Recommendation, SignalScore, VisibilityReport } from "@/lib/types";

const EXAMPLES = ["stripe.com", "notion.so", "linear.app"];
const PROGRESS_GROUPS: Array<{
  key: string;
  title: string;
  message: string;
  stages: ProgressStage[];
}> = [
  {
    key: "validate",
    title: "Validate",
    message: "Validating domain and resolving the homepage.",
    stages: ["validating-domain"],
  },
  {
    key: "access",
    title: "Access",
    message: "Trying lightweight homepage access with protocol and www fallbacks.",
    stages: ["fetching-homepage", "browser-fallback"],
  },
  {
    key: "crawl",
    title: "Crawl",
    message: "Checking robots, sitemap coverage, and reachable pricing, FAQ, use-case, and proof pages.",
    stages: ["checking-robots", "checking-sitemap", "discovering-pages", "crawling-pages", "extracting-evidence", "synthesizing-report"],
  },
  {
    key: "compare-save",
    title: "Compare and save",
    message: "Checking previous runs, saving this run, and completing the report.",
    stages: ["loading-history", "saving-snapshot", "complete"],
  },
];

const STAGE_TO_GROUP_INDEX = new Map<ProgressStage, number>(
  PROGRESS_GROUPS.flatMap((group, index) => group.stages.map((stage) => [stage, index] as const)),
);

function getStepCompletion(group: (typeof PROGRESS_GROUPS)[number], latestStage: ProgressStage | null, isComplete: boolean) {
  if (isComplete) return 100;
  if (!latestStage) return 8;

  const stageIndex = group.stages.indexOf(latestStage);
  if (stageIndex === -1) return 0;

  return Math.min(95, Math.max(8, Math.round(((stageIndex + 1) / (group.stages.length + 1)) * 100)));
}

function scoreTone(score: number) {
  if (score >= 75) {
    return {
      text: "text-emerald-700",
      fill: "bg-emerald-500",
      track: "bg-emerald-100",
      badge: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
    };
  }

  if (score >= 55) {
    return {
      text: "text-amber-700",
      fill: "bg-amber-500",
      track: "bg-amber-100",
      badge: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
    };
  }

  return {
    text: "text-rose-700",
    fill: "bg-rose-500",
    track: "bg-rose-100",
    badge: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200",
  };
}

function topAnswerTone(score: number) {
  if (score >= 75) {
    return {
      score: "text-emerald-700",
      status: "text-emerald-700",
      verdict: "text-emerald-950/95",
      accent: "bg-emerald-400/75",
      scoreGlow: "bg-emerald-100/70",
    };
  }

  if (score >= 55) {
    return {
      score: "text-amber-700",
      status: "text-amber-700",
      verdict: "text-amber-950/95",
      accent: "bg-amber-400/75",
      scoreGlow: "bg-amber-100/70",
    };
  }

  return {
    score: "text-rose-700",
    status: "text-rose-700",
    verdict: "text-rose-950/95",
    accent: "bg-rose-400/75",
    scoreGlow: "bg-rose-100/70",
  };
}

function confidenceTone(confidence: string) {
  if (confidence === "High") return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (confidence === "Medium") return "bg-amber-50 text-amber-700 ring-amber-200";
  return "bg-rose-50 text-rose-700 ring-rose-200";
}

function compactText(value: string, maxLength: number) {
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (trimmed.length <= maxLength) return trimmed;

  const sliced = trimmed.slice(0, maxLength);
  const breakpoint = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf("; "), sliced.lastIndexOf(", "), sliced.lastIndexOf(" "));
  return `${sliced.slice(0, breakpoint > maxLength * 0.6 ? breakpoint : maxLength).trim()}…`;
}

function compactEvidence(items: string[], maxItems = 2, maxLength = 42) {
  return items.slice(0, maxItems).map((item) => compactText(item, maxLength));
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-500">{eyebrow}</p>
      <div className="space-y-2">
        <h2 className="text-[1.85rem] font-semibold tracking-[-0.03em] text-zinc-950 sm:text-[2.2rem]">{title}</h2>
        <p className="max-w-3xl text-sm leading-7 text-zinc-600 sm:text-base">{description}</p>
      </div>
    </div>
  );
}

function Surface({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[2rem] border border-zinc-200/80 bg-white/92 shadow-[0_20px_60px_rgba(15,23,42,0.045)] backdrop-blur ${className}`}
    >
      {children}
    </div>
  );
}

function attemptTone(attempt: FetchAttempt) {
  if (attempt.ok) return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (attempt.failure?.type === "blocked_403" || attempt.failure?.type === "rate_limited_429") {
    return "bg-amber-50 text-amber-700 ring-amber-200";
  }
  return "bg-rose-50 text-rose-700 ring-rose-200";
}

function signalTone(status: "present" | "mixed" | "absent") {
  if (status === "present") return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (status === "mixed") return "bg-amber-50 text-amber-700 ring-amber-200";
  return "bg-rose-50 text-rose-700 ring-rose-200";
}

function uniqueStrings(items: string[]) {
  return Array.from(
    new Set(
      items
        .map((item) => item.replace(/\s+/g, " ").trim())
        .filter(Boolean),
    ),
  );
}

function recommendationHints(recommendation: Recommendation, opportunities: CitationOpportunity[]) {
  const text = `${recommendation.title} ${recommendation.detail}`.toLowerCase();
  const hints = opportunities.filter((opportunity) => {
    const title = opportunity.title.toLowerCase();

    if (/faq|buyer question|explainer/.test(text)) return title.includes("faq");
    if (/comparison|alternative/.test(text)) return title.includes("comparison");
    if (/implementation|rollout|integration/.test(text)) return title.includes("implementation");
    if (/who it is for|use case|workflow|feature pages|answerable pages/.test(text)) return title.includes("use-case");

    return false;
  });

  return uniqueStrings(hints.map((item) => item.title)).slice(0, 2);
}

function buildRecommendationGroups(report: VisibilityReport) {
  return [
    { bucket: "Fix now", items: report.recommendations.fixNow },
    { bucket: "Next", items: report.recommendations.next },
    { bucket: "Later", items: report.recommendations.later },
  ].map((group) => ({
    ...group,
    items: group.items.map((item) => ({
      ...item,
      hints: recommendationHints(item, report.opportunities),
    })),
  }));
}

function SnapshotCard({ signal }: { signal: SignalScore }) {
  const tone = scoreTone(signal.score);

  return (
    <div className="rounded-[1.6rem] border border-zinc-200/80 bg-white p-5 shadow-[0_12px_30px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-zinc-600">{signal.label}</p>
          <p className={`mt-2 text-3xl font-semibold tracking-tight ${tone.text}`}>{signal.score}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${tone.badge}`}>{signal.status}</span>
      </div>
      <div className={`mt-4 h-2 overflow-hidden rounded-full ${tone.track}`}>
        <div className={`h-full rounded-full ${tone.fill}`} style={{ width: `${signal.score}%` }} />
      </div>
      <p className="mt-3 text-sm leading-6 text-zinc-600">{signal.detail}</p>
    </div>
  );
}

export function DomainDiagnostic() {
  const [domain, setDomain] = useState("");
  const [loading, setLoading] = useState(false);
  const [progressEvents, setProgressEvents] = useState<ProgressEvent[]>([]);
  const [report, setReport] = useState<VisibilityReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dotCount, setDotCount] = useState(1);
  const reportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loading) {
      setDotCount(1);
      return;
    }

    const intervalId = window.setInterval(() => {
      setDotCount((current) => (current % 3) + 1);
    }, 450);

    return () => window.clearInterval(intervalId);
  }, [loading]);

  const latestProgressStage = progressEvents.length ? progressEvents[progressEvents.length - 1]?.stage : null;
  const activeProgressIndex = latestProgressStage ? (STAGE_TO_GROUP_INDEX.get(latestProgressStage) ?? 0) : loading ? 0 : -1;
  const progressFeed = PROGRESS_GROUPS;
  const progressComplete = latestProgressStage === "complete";
  const runningDots = ".".repeat(dotCount);
  const answerTone = report ? topAnswerTone(report.summary.score) : null;
  const recommendationGroups = report ? buildRecommendationGroups(report) : [];
  const explanationSignals = report
    ? [...report.evidence.observedSignals]
        .sort((left, right) => {
          const rank = { present: 0, mixed: 1, absent: 2 } as const;
          return rank[left.status] - rank[right.status];
        })
        .slice(0, 3)
    : [];
  const explanationGaps = report
    ? uniqueStrings([...report.blockers, ...report.evidence.missingSignals, ...report.interpretation.uncertainties]).slice(0, 5)
    : [];
  const explanationSnippets = report ? report.evidence.snippets.slice(0, 2) : [];

  async function readStreamingResponse(response: Response) {
    if (!response.body) {
      throw new Error("Streaming response body was unavailable.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.trim()) continue;
        const payload = JSON.parse(line) as
          | { type: "progress"; event: ProgressEvent }
          | { type: "result"; report: VisibilityReport }
          | { type: "error"; error: string };

        if (payload.type === "progress") {
          setProgressEvents((current) => {
            if (current[current.length - 1]?.stage === payload.event.stage) {
              return [...current.slice(0, -1), payload.event];
            }
            return [...current, payload.event];
          });
        }

        if (payload.type === "error") {
          throw new Error(payload.error);
        }

        if (payload.type === "result") {
          setReport(payload.report);
          requestAnimationFrame(() => {
            reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        }
      }
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const value = domain.trim();
    if (!value) {
      setError("Enter a domain like stripe.com.");
      return;
    }

    setLoading(true);
    setError(null);
    setReport(null);
    setProgressEvents([]);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ domain: value }),
      });

      if (!response.ok && !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "The analysis did not complete.");
      }

      await readStreamingResponse(response);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[linear-gradient(180deg,#fcfcfd_0%,#f7f7f8_44%,#f4f4f5_100%)] text-zinc-950">
      <div className="absolute inset-x-0 top-0 -z-10 h-[28rem] bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.10),_rgba(255,255,255,0)_56%)]" />
      <div className="absolute left-1/2 top-0 -z-10 h-[24rem] w-[24rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,_rgba(255,255,255,0.9),_rgba(255,255,255,0))] blur-3xl" />

      <main className="mx-auto flex w-full max-w-[1180px] flex-col gap-16 px-5 py-6 sm:px-8 lg:px-10 lg:py-10">
        <section className="pt-3 sm:pt-5">
          <Surface className="overflow-hidden px-5 py-6 sm:px-8 sm:py-8 xl:px-12 xl:py-10">
            <div className="grid gap-5 xl:grid-cols-2 xl:items-stretch">
              <div className="flex h-full flex-col rounded-[1.7rem] border border-zinc-200/80 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(247,249,252,0.98)_100%)] p-4 shadow-[0_18px_48px_rgba(15,23,42,0.045)] sm:p-5">
                <div className="space-y-6 text-left">
                  <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-200">
                    <Compass className="h-3.5 w-3.5" />
                    Signal Atlas, an agentic system for LLM answer visibility
                  </div>

                  <div className="space-y-3 sm:space-y-4">
                    <h1 className="max-w-4xl text-4xl font-semibold tracking-[-0.055em] text-zinc-950 sm:text-[3.6rem] lg:text-[4rem] lg:leading-[0.98]">
                      How does your website show up in LLM answers?
                    </h1>
                    <p className="max-w-[38rem] text-base leading-7 text-zinc-600 sm:text-[1.02rem] sm:leading-8">
                      Enter your domain to see whether your business is likely to appear in LLM answers, how it may be described, and what to change to improve visibility.
                    </p>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="rounded-[1.9rem] border border-zinc-200/90 bg-white p-2.5 shadow-[0_18px_46px_rgba(15,23,42,0.055)]">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 items-center gap-3 rounded-[1.3rem] px-4 py-3.5 text-zinc-500">
                          <Globe className="h-5 w-5 flex-none text-zinc-400" />
                          <input
                            type="text"
                            inputMode="url"
                            autoComplete="off"
                            value={domain}
                            onChange={(event) => setDomain(event.target.value)}
                            placeholder="Enter a domain, for example stripe.com"
                            className="w-full border-0 bg-transparent text-[15px] text-zinc-950 outline-none placeholder:text-zinc-400"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={loading}
                          className="inline-flex items-center justify-center gap-2 rounded-[1.3rem] bg-sky-600 px-6 py-3.5 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {loading ? "Analyzing" : "Check visibility"}
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-sm text-zinc-500">
                      <span>Try</span>
                      {EXAMPLES.map((example) => (
                        <button
                          key={example}
                          type="button"
                          onClick={() => setDomain(example)}
                          className="rounded-full bg-zinc-100 px-3 py-1.5 transition hover:bg-zinc-200"
                        >
                          {example}
                        </button>
                      ))}
                    </div>

                    <p className="max-w-3xl text-sm leading-6 text-zinc-500">
                      Uses accessible public-web evidence to estimate likely LLM answer visibility. It does not claim direct reads from closed AI platforms.
                    </p>
                  </form>

                  {error ? (
                    <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
                      <p>{error}</p>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="flex h-full flex-col rounded-[1.7rem] border border-zinc-200/80 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(247,249,252,0.98)_100%)] p-4 shadow-[0_18px_48px_rgba(15,23,42,0.045)] sm:p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-500">Agentic Workflow</p>
                <h2 className="mt-3 text-[1.65rem] font-semibold tracking-[-0.03em] text-zinc-950 sm:text-[1.95rem]">Estimating how your business may show up</h2>
                <p className="mt-2.5 max-w-xl text-sm leading-6 text-zinc-600 sm:text-[0.95rem]">
                  This reflects the real crawl and report pipeline, now condensed into four clearer steps.
                </p>
                <div className="mt-4 space-y-2.5 rounded-[1.5rem] border border-zinc-200 bg-zinc-50/90 p-3.5 sm:p-4">
                  {progressFeed.map((event, index) => {
                    const isComplete = activeProgressIndex >= 0 ? index < activeProgressIndex || (progressComplete && index === activeProgressIndex) : false;
                    const isActive = activeProgressIndex >= 0 ? index === activeProgressIndex && !progressComplete : false;
                    const completion = isComplete ? 100 : isActive ? getStepCompletion(event, latestProgressStage, progressComplete) : 0;
                    const statusLabel = isComplete ? "Completed" : isActive ? `Running${runningDots}` : "Waiting";

                    return (
                      <div
                        key={`${event.key}-${index}`}
                        className={`rounded-[1.2rem] px-3.5 py-3 transition ${isActive ? "bg-white ring-1 ring-inset ring-sky-200 shadow-sm" : "bg-white/70"}`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium ${
                              isActive
                                ? "bg-sky-600 text-white"
                                : isComplete
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-zinc-200 text-zinc-500"
                            }`}
                          >
                            {isComplete ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-zinc-900">{event.message}</p>
                                <p className="mt-1 text-xs uppercase tracking-[0.18em] text-zinc-500">{event.title}</p>
                              </div>
                              <div className="text-right">
                                <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${isActive ? "text-sky-600" : isComplete ? "text-emerald-600" : "text-zinc-400"}`}>
                                  {statusLabel}
                                </p>
                                <p className="mt-1 text-xs font-medium text-zinc-500">{completion}%</p>
                              </div>
                            </div>
                            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-200/80">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${isActive ? "bg-sky-500" : isComplete ? "bg-emerald-500" : "bg-zinc-300"}`}
                                style={{ width: `${completion}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </Surface>
        </section>


        {report ? (
          <div ref={reportRef} className="space-y-8 pb-16">
            <section className="space-y-6">
              <SectionHeading
                eyebrow="Visibility snapshot"
                title="What helps or hurts your LLM visibility"
                description="A compact read on the signals that most affect whether your business is likely to be surfaced and how clearly it may be described."
              />
              <Surface className="overflow-hidden border-sky-100 bg-[linear-gradient(180deg,#fbfdff_0%,#eef5ff_100%)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] sm:p-6">
                <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.62fr)_minmax(0,1.38fr)] lg:items-start lg:gap-x-0">
                    <div className="space-y-4 lg:pr-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-500">
                        {report.reportKind === "blocked" ? "Blocked-site report" : report.reportKind === "limited" ? "Limited-evidence report" : report.reportKind === "partial" ? "Partial report" : report.reportKind === "invalid" ? "Invalid-domain report" : "Top answer"}
                      </p>
                      <div className="flex items-end gap-3">
                        <div className={`rounded-[1.4rem] px-3 py-2 ${answerTone?.scoreGlow}`}>
                          <p className={`text-6xl font-semibold tracking-[-0.06em] sm:text-7xl ${answerTone?.score}`}>{report.summary.score}</p>
                        </div>
                        <p className={`pb-2.5 text-sm font-medium ${answerTone?.status}`}>
                          {report.reportKind === "full" ? "likely LLM visibility" : report.reportKind === "partial" ? "partial visibility report" : report.reportKind === "limited" ? "limited-confidence visibility" : report.reportKind === "blocked" ? "access-limited run" : "input check"}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 lg:-ml-14 lg:pt-1">
                      <div className="flex items-start gap-3">
                        <div className={`mt-1.5 h-10 w-1 rounded-full ${answerTone?.accent}`} />
                        <p className={`max-w-3xl text-[1.28rem] font-medium leading-8 sm:text-[1.45rem] sm:leading-9 ${answerTone?.verdict}`}>
                          {report.summary.verdict}
                        </p>
                      </div>
                      <p className="max-w-3xl text-sm leading-6 text-zinc-600 sm:text-[0.98rem]">
                        {report.summary.explanation}
                      </p>
                      {report.accessibilityCaveat ? (
                        <div className="rounded-[1.15rem] border border-amber-100 bg-amber-50/80 px-4 py-3 text-sm leading-6 text-amber-800">
                          {report.accessibilityCaveat}
                        </div>
                      ) : null}
                      <div className="rounded-[1.15rem] border border-white/70 bg-white/72 px-4 py-3 backdrop-blur-sm">
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">What this means</p>
                        <p className="mt-1.5 text-sm leading-6 text-zinc-700">{report.summary.whatThisMeans}</p>
                      </div>
                    </div>
                  </div>
              </Surface>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {report.snapshot.map((signal) => (
                  <SnapshotCard key={signal.key} signal={signal} />
                ))}
              </div>
            </section>

            <section className="space-y-6">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="How you may show up"
                  title="Likely answer patterns"
                  description={report.reportKind === "blocked" ? "These stay intentionally conservative because the site blocked enough access that deeper answer simulation would be misleading." : report.reportKind === "limited" || report.reportKind === "partial" ? "These are inferred from incomplete public evidence, so confidence is lower than a full report." : "These are inferred sample answer patterns based on the accessible site content. They are not direct captures from closed LLM platforms."}
                />
                <div className="mt-8 grid gap-4 md:grid-cols-2">
                  {report.likelyAnswers.map((item) => {
                    const evidence = compactEvidence(item.evidence);

                    return (
                      <div key={item.key} className="flex h-full flex-col rounded-[1.45rem] border border-zinc-200 bg-zinc-50/80 p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                            <MessageSquareQuote className="h-4 w-4 text-sky-600" />
                            {item.label}
                          </div>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${confidenceTone(item.confidence)}`}>
                            {item.confidence}
                          </span>
                        </div>
                        <p className="mt-3 text-[1.02rem] font-medium leading-7 text-zinc-950">{compactText(item.answer, 145)}</p>
                        <p className="mt-2.5 text-sm leading-6 text-zinc-600">{compactText(item.why, 88)}</p>
                        {evidence.length ? (
                          <div className="mt-4 flex flex-wrap gap-2">
                            {evidence.map((evidenceItem, index) => (
                              <span
                                key={`${item.key}-evidence-${index}`}
                                className="inline-flex items-center rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200"
                              >
                                {evidenceItem}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </Surface>

              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="How you may be described"
                  title="What an LLM may infer from your site"
                  description={report.interpretation.confidenceSummary}
                />
                <div className="mt-8 grid gap-4 md:grid-cols-2">
                  {[
                    { label: "What the business likely is", field: report.interpretation.company },
                    { label: "Who it likely serves", field: report.interpretation.audience },
                    { label: "What it likely does", field: report.interpretation.offering },
                  ].map(({ label, field }) => {
                    const evidence = compactEvidence(field.evidence);

                    return (
                      <div key={label} className="flex h-full flex-col rounded-[1.45rem] border border-zinc-200 bg-zinc-50/80 p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm font-medium text-zinc-700">{label}</p>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${confidenceTone(field.confidence)}`}>
                            {field.confidence}
                          </span>
                        </div>
                        <p className="mt-3 text-[1.02rem] font-medium leading-7 text-zinc-950">{compactText(field.value, 136)}</p>
                        <p className="mt-2.5 text-sm leading-6 text-zinc-600">{compactText(field.note, 88)}</p>
                        {evidence.length ? (
                          <div className="mt-4 flex flex-wrap gap-2">
                            {evidence.map((evidenceItem, index) => (
                              <span
                                key={`${label}-evidence-${index}`}
                                className="inline-flex items-center rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200"
                              >
                                {evidenceItem}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </Surface>
            </section>

            <section className="space-y-6">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="Why this result looks this way"
                  title="Why this result looks this way"
                  description={report.evidence.summary}
                />
                <div className="mt-8 grid gap-4 xl:grid-cols-[1.08fr_0.92fr]">
                  <div className="rounded-[1.6rem] border border-zinc-200/80 bg-zinc-50/75 p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">What is supporting this</p>
                    <div className="mt-4 space-y-3">
                      {explanationSignals.length ? (
                        explanationSignals.map((signal) => (
                          <div key={signal.key} className="rounded-[1.25rem] bg-white/90 p-4 ring-1 ring-inset ring-zinc-200/80">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <p className="text-sm font-medium text-zinc-900">{signal.label}</p>
                              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${signalTone(signal.status)}`}>
                                {signal.status}
                              </span>
                            </div>
                            <p className="mt-2.5 text-sm leading-6 text-zinc-600">{compactText(signal.finding, 132)}</p>
                            {signal.supportingPages.length ? (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {signal.supportingPages.slice(0, 2).map((page) => (
                                  <a
                                    key={page.url}
                                    href={page.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex min-w-0 items-center gap-1 rounded-full bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200 transition hover:bg-white"
                                  >
                                    <span className="max-w-[14rem] truncate">{page.title}</span>
                                    <ChevronRight className="h-3.5 w-3.5 flex-none text-zinc-400" />
                                  </a>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        ))
                      ) : (
                        <div className="rounded-[1.25rem] bg-white/90 px-4 py-3 text-sm leading-6 text-zinc-600 ring-1 ring-inset ring-zinc-200/80">
                          The accessible crawl did not capture a strong supporting signal worth highlighting here.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-[1.6rem] border border-zinc-200/80 bg-zinc-50/75 p-5">
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">What keeps the read cautious</p>
                      <p className="mt-2 text-sm leading-6 text-zinc-600">{report.interpretation.confidenceSummary}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {explanationGaps.length ? (
                          explanationGaps.map((item, index) => (
                            <span
                              key={`explanation-gap-${index}`}
                              className="inline-flex items-center rounded-full bg-white px-3 py-2 text-sm font-medium text-zinc-700 ring-1 ring-inset ring-zinc-200"
                            >
                              {compactText(item, 72)}
                            </span>
                          ))
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            No major blocker surfaced in the accessible crawl.
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-[1.6rem] border border-zinc-200/80 bg-zinc-50/75 p-5">
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">Inspect the evidence</p>
                      <div className="mt-4 space-y-3">
                        {explanationSnippets.length ? (
                          explanationSnippets.map((snippet) => (
                            <div key={`${snippet.pageUrl}-${snippet.label}`} className="rounded-[1.25rem] bg-white/90 p-4 ring-1 ring-inset ring-zinc-200/80">
                              <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                                <ScanSearch className="h-4 w-4 text-sky-600" />
                                {snippet.label}
                              </div>
                              <p className="mt-3 text-sm leading-6 text-zinc-600">{compactText(snippet.snippet, 180)}</p>
                              <a
                                href={snippet.pageUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-3 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-800"
                              >
                                {snippet.pageTitle}
                                <ChevronRight className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          ))
                        ) : (
                          <div className="rounded-[1.25rem] bg-white/90 px-4 py-3 text-sm leading-6 text-zinc-600 ring-1 ring-inset ring-zinc-200/80">
                            This run did not capture a standout evidence snippet to preview here.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </Surface>

            </section>

            <section className="space-y-6">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="What to improve"
                  title="A concrete action plan"
                  description="Recommendations ordered by how much they may improve your likelihood of being surfaced, described clearly, and matched to audience questions."
                />
                <div className="mt-8 grid gap-5 lg:grid-cols-3">
                  {recommendationGroups.map((group) => (
                    <div key={group.bucket} className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-4">
                      <p className="text-sm font-semibold text-zinc-900">{group.bucket}</p>
                      <div className="mt-4 space-y-3">
                        {group.items.map((item) => (
                          <div key={item.title} className="rounded-[1.25rem] border border-white/80 bg-white/90 p-4 shadow-[0_8px_20px_rgba(15,23,42,0.03)] ring-1 ring-inset ring-zinc-200">
                            <p className="text-sm font-medium text-zinc-950">{item.title}</p>
                            <p className="mt-2 text-sm leading-6 text-zinc-600">{compactText(item.detail, 148)}</p>
                            {item.hints.length ? (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {item.hints.map((hint) => (
                                  <span
                                    key={`${item.title}-${hint}`}
                                    className="inline-flex items-center rounded-full bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200"
                                  >
                                    Consider creating: {hint}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            <p className="mt-3 text-xs font-medium uppercase tracking-[0.18em] text-zinc-500">{compactText(item.impact, 72)}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </Surface>
            </section>

            <section className="space-y-6">
              {report.competitors && report.competitors.length ? (
                <Surface className="p-6 sm:p-8">
                  <SectionHeading
                    eyebrow="Optional lens"
                    title="Likely peers"
                    description="Only shown when the category appears clear enough to infer a comparison set."
                  />
                  <div className="mt-6 flex flex-wrap gap-3">
                    {report.competitors.map((competitor) => (
                      <span
                        key={competitor}
                        className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-700 ring-1 ring-inset ring-zinc-200"
                      >
                        <Search className="h-4 w-4" />
                        {competitor}
                      </span>
                    ))}
                  </div>
                </Surface>
              ) : null}

              <Surface className="overflow-hidden border-zinc-200/70 bg-white/82 p-0 shadow-[0_18px_48px_rgba(15,23,42,0.04)]">
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 sm:px-8 [&::-webkit-details-marker]:hidden">
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-500">Technical details</p>
                      <p className="text-lg font-semibold tracking-[-0.02em] text-zinc-950 sm:text-[1.35rem]">How this run was produced</p>
                      <p className="max-w-3xl text-sm leading-6 text-zinc-600">
                        Crawl summary, access diagnostics, methodology notes, and the specific pages behind this report.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="hidden rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200 sm:inline-flex">
                        Expand
                      </span>
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 ring-1 ring-inset ring-zinc-200 transition group-open:rotate-90">
                        <ChevronRight className="h-4 w-4" />
                      </div>
                    </div>
                  </summary>

                  <div className="border-t border-zinc-200/70 bg-[linear-gradient(180deg,rgba(248,250,252,0.72)_0%,rgba(255,255,255,0.88)_100%)] px-6 py-6 sm:px-8 sm:py-8">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      {[
                        ["Pages discovered", String(report.crawlSummary.pagesDiscovered)],
                        ["Pages analyzed", String(report.crawlSummary.pagesAnalyzed)],
                        ["Pages skipped", String(report.crawlSummary.pagesSkipped)],
                        ["Structured data", report.crawlSummary.structuredDataDetected ? "Detected" : "Not detected"],
                      ].map(([label, value]) => (
                        <div key={String(label)} className="rounded-[1.3rem] bg-white/88 p-4 ring-1 ring-inset ring-zinc-200/80">
                          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{label}</p>
                          <p className="mt-2 text-sm leading-6 text-zinc-800">{value}</p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-5 grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
                      <div className="space-y-4">
                        <div className="rounded-[1.5rem] bg-white/88 p-5 ring-1 ring-inset ring-zinc-200/80">
                          <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                            <ShieldCheck className="h-4 w-4 text-sky-600" />
                            Crawl and access
                          </div>
                          <div className="mt-4 grid gap-3 sm:grid-cols-2">
                            {[
                              ["Sitemap", report.crawlSummary.sitemapStatus],
                              ["Robots", report.crawlSummary.robotsStatus],
                              ["Page types found", report.crawlSummary.pageTypesFound.join(", ") || "None captured"],
                              ["Proof loop", report.comparison ? "Previous run compared" : "First saved run"],
                            ].map(([label, value]) => (
                              <div key={String(label)} className="rounded-[1.15rem] bg-zinc-50/85 px-4 py-3 ring-1 ring-inset ring-zinc-200/80">
                                <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{label}</p>
                                <p className="mt-2 text-sm leading-6 text-zinc-700">{value}</p>
                              </div>
                            ))}
                          </div>
                          <div className="mt-4 space-y-3">
                            {report.fetchAttempts.map((attempt) => (
                              <div key={attempt.url} className="rounded-[1.15rem] bg-zinc-50/85 px-4 py-3 ring-1 ring-inset ring-zinc-200/80">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <p className="text-sm font-medium text-zinc-900">{attempt.url}</p>
                                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${attemptTone(attempt)}`}>
                                    {attempt.ok ? "accessible" : attempt.failure?.type || "failed"}
                                  </span>
                                </div>
                                <p className="mt-2 text-sm leading-6 text-zinc-600">
                                  {attempt.ok ? `Accessible${attempt.finalUrl && attempt.finalUrl !== attempt.url ? `, resolved to ${attempt.finalUrl}` : ""}.` : attempt.failure?.message || "Access failed."}
                                </p>
                              </div>
                            ))}
                          </div>
                          <div className="mt-4 grid gap-3 sm:grid-cols-2">
                            <div className="rounded-[1.15rem] bg-zinc-50/85 p-4 ring-1 ring-inset ring-zinc-200/80">
                              <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">Browser fallback</p>
                              <p className="mt-2 text-sm leading-6 text-zinc-700">
                                {report.browserFallback.attempted
                                  ? report.browserFallback.succeeded
                                    ? "Browser fallback recovered usable rendered HTML."
                                    : report.browserFallback.available
                                      ? "Browser fallback was attempted but did not recover enough real site content."
                                      : "Browser fallback is not available in this environment."
                                  : "Browser fallback was not needed for this run."}
                              </p>
                            </div>
                            <div className="rounded-[1.15rem] bg-zinc-50/85 p-4 ring-1 ring-inset ring-zinc-200/80">
                              <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">Primary limitation</p>
                              <p className="mt-2 text-sm leading-6 text-zinc-700">{report.primaryFailure?.message || "No major access limitation was detected."}</p>
                            </div>
                          </div>
                          <div className="mt-4 space-y-3">
                            {report.crawlSummary.crawlConstraints.length ? (
                              report.crawlSummary.crawlConstraints.map((item, index) => (
                                <div key={`crawl-constraint-${index}`} className="rounded-[1.15rem] bg-zinc-50/85 px-4 py-3 text-sm leading-6 text-zinc-600 ring-1 ring-inset ring-zinc-200/80">
                                  {item}
                                </div>
                              ))
                            ) : (
                              <div className="rounded-[1.15rem] bg-zinc-50/85 px-4 py-3 text-sm leading-6 text-zinc-600 ring-1 ring-inset ring-zinc-200/80">
                                No notable crawl constraints were encountered in this run.
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="rounded-[1.5rem] bg-white/88 p-5 ring-1 ring-inset ring-zinc-200/80">
                          <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                            <FileStack className="h-4 w-4 text-sky-600" />
                            Page-type mix
                          </div>
                          <div className="mt-4 grid gap-3 sm:grid-cols-2">
                            {report.evidence.pageTypeBreakdown.map((item) => (
                              <div key={item.type} className="flex items-center justify-between gap-3 rounded-[1.15rem] bg-zinc-50/85 px-4 py-3 ring-1 ring-inset ring-zinc-200/80">
                                <span className="text-sm font-medium text-zinc-800">{item.type}</span>
                                <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200">
                                  {item.count}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div className="rounded-[1.5rem] bg-white/88 p-5 ring-1 ring-inset ring-zinc-200/80">
                          <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                            <ShieldCheck className="h-4 w-4 text-sky-600" />
                            Methodology and honesty
                          </div>
                          <div className="mt-4 space-y-3 text-sm leading-6 text-zinc-600">
                            {report.methodology.map((item, index) => (
                              <div key={`methodology-${index}`} className="flex items-start gap-3 rounded-[1.15rem] bg-zinc-50/85 px-4 py-3 ring-1 ring-inset ring-zinc-200/80">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-sky-600" />
                                <span>{item}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-[1.5rem] bg-white/88 p-5 ring-1 ring-inset ring-zinc-200/80">
                          <p className="text-sm font-medium text-zinc-800">Pages analyzed</p>
                          <div className="mt-4 space-y-3">
                            {report.pagesAnalyzed.map((page) => (
                              <a
                                key={page.url}
                                href={page.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-between gap-4 rounded-[1.2rem] bg-zinc-50/85 px-4 py-3 transition hover:bg-white ring-1 ring-inset ring-zinc-200/80"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-zinc-900">{page.title}</p>
                                  <p className="truncate text-sm text-zinc-500">{page.url}</p>
                                </div>
                                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200">
                                  {page.pageType}
                                  <ChevronRight className="h-3 w-3" />
                                </span>
                              </a>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </details>
              </Surface>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
