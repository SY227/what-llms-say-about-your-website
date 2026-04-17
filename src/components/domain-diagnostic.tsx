"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Compass,
  FileStack,
  Globe,
  Layers3,
  LoaderCircle,
  MessageSquareQuote,
  Radar,
  RefreshCcw,
  ScanSearch,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import type { FetchAttempt, ProgressEvent, SignalScore, VisibilityReport } from "@/lib/types";

const EXAMPLES = ["stripe.com", "notion.so", "linear.app"];
const HERO_BENEFITS = [
  "See if you’re likely to show up",
  "See how AI may describe you",
  "Understand what helps or hurts",
  "Get the next best fixes",
];
const HERO_CAPABILITIES = [
  { label: "Likely answers", value: "Included" },
  { label: "Evidence", value: "Observed live" },
  { label: "Proof loop", value: "Built in" },
];
const DEFAULT_PROGRESS: ProgressEvent[] = [
  { stage: "validating-domain", message: "Checking the domain and resolving the homepage." },
  { stage: "fetching-homepage", message: "Inspecting the core site content." },
  { stage: "checking-robots", message: "Checking robots.txt for crawl constraints." },
  { stage: "checking-sitemap", message: "Finding pages most likely to shape AI answers." },
  { stage: "discovering-pages", message: "Ranking pricing, FAQ, use-case, and proof pages." },
  { stage: "crawling-pages", message: "Crawling the pages most likely to influence how your business is described." },
  { stage: "browser-fallback", message: "Trying browser fallback if lightweight access is blocked or too thin." },
  { stage: "synthesizing-report", message: "Estimating likely LLM visibility and answer patterns." },
  { stage: "saving-snapshot", message: "Saving this run so the next rerun can compare likely visibility changes." },
];

function formatDate(value?: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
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

function confidenceTone(confidence: string) {
  if (confidence === "High") return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (confidence === "Medium") return "bg-amber-50 text-amber-700 ring-amber-200";
  return "bg-rose-50 text-rose-700 ring-rose-200";
}

function deltaTone(delta: number) {
  if (delta > 0) return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (delta < 0) return "bg-rose-50 text-rose-700 ring-rose-200";
  return "bg-zinc-100 text-zinc-600 ring-zinc-200";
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
  const reportRef = useRef<HTMLDivElement | null>(null);

  const analyzedAt = useMemo(() => formatDate(report?.analyzedAt), [report?.analyzedAt]);
  const previousRunAt = useMemo(() => formatDate(report?.comparison?.previousRunAt), [report?.comparison?.previousRunAt]);
  const progressFeed = progressEvents.length ? progressEvents : DEFAULT_PROGRESS;
  const currentStage = progressFeed[progressFeed.length - 1];
  const recommendationGroups = report
    ? [
        { bucket: "Fix now", items: report.recommendations.fixNow },
        { bucket: "Next", items: report.recommendations.next },
        { bucket: "Later", items: report.recommendations.later },
      ]
    : [];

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

      <main className="mx-auto flex w-full max-w-[1280px] flex-col gap-16 px-5 py-6 sm:px-8 lg:px-10 lg:py-10">
        <section className="pt-2 sm:pt-4">
          <Surface className="overflow-hidden px-6 py-8 sm:px-8 sm:py-10 xl:px-12 xl:py-14">
            <div className="grid gap-12 xl:grid-cols-[1.06fr_0.94fr] xl:items-center">
              <div className="max-w-3xl space-y-9">
                <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-200">
                  <Compass className="h-3.5 w-3.5" />
                  Signal Atlas, LLM answer visibility for businesses
                </div>

                <div className="space-y-4 sm:space-y-6">
                  <h1 className="max-w-4xl text-4xl font-semibold tracking-[-0.055em] text-zinc-950 sm:text-5xl lg:text-[4.35rem] lg:leading-[1.01]">
                    Do you show up in LLM answers?
                  </h1>
                  <p className="max-w-[41rem] text-base leading-8 text-zinc-600 sm:text-[1.08rem] sm:leading-[2rem]">
                    Enter your domain to see whether your business is likely to appear in LLM answers, how it may be described, and what to change to improve visibility.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="rounded-[1.8rem] border border-zinc-200 bg-white p-2.5 shadow-[0_16px_40px_rgba(15,23,42,0.05)]">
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
                        className="inline-flex items-center justify-center gap-2 rounded-[1.3rem] bg-sky-600 px-5 py-3.5 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {loading ? "Analyzing" : "Check visibility"}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-500">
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

                  <p className="max-w-2xl text-sm leading-6 text-zinc-500">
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

              <div className="rounded-[2rem] border border-zinc-200/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.9)_0%,rgba(247,250,252,0.92)_100%)] p-6 shadow-[0_18px_50px_rgba(15,23,42,0.045)] sm:p-7 xl:p-8">
                <div className="space-y-8">
                  <div className="flex items-center gap-2 text-[0.82rem] font-medium text-zinc-600">
                    <Sparkles className="h-4 w-4 text-sky-600" />
                    A premium diagnostic, not a generic dashboard
                  </div>

                  <div className="space-y-6 rounded-[1.75rem] bg-white/68 p-5 ring-1 ring-inset ring-white/85 sm:p-6">
                    <div className="grid gap-8 lg:grid-cols-[0.88fr_1.12fr] lg:items-start">
                      <div className="space-y-5">
                      <div className="space-y-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-500">Report at a glance</p>
                        <p className="text-[2.2rem] font-semibold tracking-[-0.04em] text-zinc-950 sm:text-[2.45rem]">Do I show up?</p>
                        <p className="max-w-md text-[0.98rem] leading-7 text-zinc-600">
                          A clear verdict on likely LLM visibility, how your business may be described, and the most useful next fixes.
                        </p>
                      </div>

                      <div className="grid gap-3 pt-2">
                        {HERO_CAPABILITIES.map((item) => (
                          <div key={item.label} className="flex items-center justify-between gap-4 rounded-[1.15rem] bg-white/82 px-4 py-3.5 ring-1 ring-inset ring-zinc-200/70">
                            <div className="flex items-center gap-3">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-50 text-sky-600 ring-1 ring-inset ring-sky-100">
                                <BadgeCheck className="h-4 w-4" />
                              </div>
                              <span className="text-sm font-medium text-zinc-800">{item.label}</span>
                            </div>
                            <span className="text-sm font-medium text-zinc-500">{item.value}</span>
                          </div>
                        ))}
                      </div>
                      </div>

                      <div className="space-y-5 pt-1">
                        <div className="space-y-3">
                          <div className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                            <Radar className="h-4 w-4 text-zinc-500" />
                            What you’ll get
                          </div>
                          <p className="max-w-xl text-[1.02rem] leading-7 text-zinc-600">
                            A calm, inspectable view of whether your business is likely to appear, how it may sound in answers, and what to improve next.
                          </p>
                        </div>

                        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                          {HERO_BENEFITS.map((item) => (
                            <div key={item} className="flex items-start gap-3 rounded-[1.25rem] py-1.5">
                              <div className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-full bg-white/88 text-sky-600 ring-1 ring-inset ring-zinc-200/80">
                                <CheckCircle2 className="h-4 w-4" />
                              </div>
                              <p className="max-w-[15rem] text-[0.98rem] leading-7 text-zinc-700">{item}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Surface>
        </section>

        {loading ? (
          <Surface className="p-6 sm:p-8">
            <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
              <div className="space-y-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-500">In progress</p>
                <h2 className="text-3xl font-semibold tracking-tight text-zinc-950">Estimating how your business may show up</h2>
                <p className="max-w-lg text-sm leading-7 text-zinc-600 sm:text-base">
                  This reflects the real crawl and report pipeline, not a fake staged animation.
                </p>
                {currentStage ? (
                  <div className="rounded-[1.5rem] border border-sky-100 bg-sky-50/70 px-4 py-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-sky-700">
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      {currentStage.message}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="space-y-3 rounded-[1.8rem] border border-zinc-200 bg-zinc-50/90 p-4 sm:p-5">
                {progressFeed.map((event, index) => {
                  const isComplete = index < progressFeed.length - 1 || !loading;
                  const isActive = index === progressFeed.length - 1 && loading;
                  return (
                    <div
                      key={`${event.stage}-${index}`}
                      className={`rounded-[1.35rem] px-4 py-3 transition ${isActive ? "bg-white ring-1 ring-inset ring-sky-200 shadow-sm" : "bg-white/70"}`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                            isActive
                              ? "bg-sky-600 text-white"
                              : isComplete
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-zinc-200 text-zinc-500"
                          }`}
                        >
                          {isComplete && !isActive ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-zinc-900">{event.message}</p>
                          <p className="mt-1 text-xs text-zinc-500">{event.stage.replace(/-/g, " ")}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Surface>
        ) : null}

        {report ? (
          <div ref={reportRef} className="space-y-8 pb-16">
            <Surface className="overflow-hidden p-6 sm:p-8">
              <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr] xl:items-start">
                <div className="rounded-[1.85rem] border border-sky-100 bg-[linear-gradient(180deg,#fbfdff_0%,#eef5ff_100%)] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-500">
                    {report.reportKind === "blocked" ? "Blocked-site report" : report.reportKind === "limited" ? "Limited-evidence report" : report.reportKind === "partial" ? "Partial report" : report.reportKind === "invalid" ? "Invalid-domain report" : "Top answer"}
                  </p>
                  <div className="mt-5 flex items-end gap-4">
                    <p className="text-7xl font-semibold tracking-[-0.06em] text-zinc-950">{report.summary.score}</p>
                    <p className="pb-3 text-sm text-zinc-500">
                      {report.reportKind === "full" ? "likely LLM visibility" : report.reportKind === "partial" ? "partial visibility report" : report.reportKind === "limited" ? "limited-confidence visibility" : report.reportKind === "blocked" ? "access-limited run" : "input check"}
                    </p>
                  </div>
                  <p className="mt-5 max-w-md text-xl font-medium leading-9 text-zinc-950">{report.summary.verdict}</p>
                  <p className="mt-3 max-w-lg text-sm leading-7 text-zinc-600">{report.summary.explanation}</p>
                  {report.accessibilityCaveat ? (
                    <div className="mt-4 rounded-[1.25rem] border border-amber-100 bg-amber-50/80 px-4 py-3 text-sm leading-6 text-amber-800">
                      {report.accessibilityCaveat}
                    </div>
                  ) : null}
                  <div className="mt-5 rounded-[1.4rem] border border-white/80 bg-white/80 px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">What this means</p>
                    <p className="mt-2 text-sm leading-7 text-zinc-700">{report.summary.whatThisMeans}</p>
                  </div>
                </div>

                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-500">
                    <span className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1.5 font-medium text-zinc-700 ring-1 ring-inset ring-zinc-200">
                      <BadgeCheck className="h-4 w-4" />
                      {report.domain}
                    </span>
                    {analyzedAt ? (
                      <span className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1.5 ring-1 ring-inset ring-zinc-200">
                        <Clock3 className="h-4 w-4" />
                        {analyzedAt}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1.5 ring-1 ring-inset ring-zinc-200">
                      <Bot className="h-4 w-4" />
                      {report.analysisMode === "gemini" ? "Gemini-backed analysis" : "Heuristic fallback analysis"}
                    </span>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    {report.snapshot.slice(0, 3).map((signal) => (
                      <div key={signal.key} className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                        <p className="text-sm text-zinc-600">{signal.label}</p>
                        <p className={`mt-2 text-3xl font-semibold tracking-tight ${scoreTone(signal.score).text}`}>{signal.score}</p>
                        <p className="mt-3 text-sm leading-6 text-zinc-600">{signal.detail}</p>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">{report.sourceNoteTitle || "Source note"}</p>
                    <p className="mt-2 text-sm leading-7 text-zinc-600">{report.sourceNote}</p>
                  </div>
                </div>
              </div>
            </Surface>

            <Surface className="p-6 sm:p-8">
              <SectionHeading
                eyebrow="Access diagnostics"
                title="What happened during access"
                description="A productized view of what the app could access, what it could not, and whether browser fallback helped."
              />
              <div className="mt-6 grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
                <div className="space-y-3">
                  {report.fetchAttempts.map((attempt) => (
                    <div key={attempt.url} className="rounded-[1.2rem] border border-zinc-200 bg-zinc-50/80 px-4 py-3">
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

                <div className="space-y-4">
                  <div className="rounded-[1.2rem] border border-zinc-200 bg-zinc-50/80 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">Browser fallback</p>
                    <p className="mt-2 text-sm leading-6 text-zinc-800">
                      {report.browserFallback.attempted
                        ? report.browserFallback.succeeded
                          ? "Browser fallback recovered usable rendered HTML."
                          : report.browserFallback.available
                            ? "Browser fallback was attempted but did not recover enough real site content."
                            : "Browser fallback is not available in this environment."
                        : "Browser fallback was not needed for this run."}
                    </p>
                  </div>
                  <div className="rounded-[1.2rem] border border-zinc-200 bg-zinc-50/80 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">Primary limitation</p>
                    <p className="mt-2 text-sm leading-6 text-zinc-800">{report.primaryFailure?.message || "No major access limitation was detected."}</p>
                  </div>
                </div>
              </div>
            </Surface>

            {report.comparison ? (
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="Proof loop"
                  title="What changed in your likely LLM visibility"
                  description="A compact rerun comparison that separates observed changes from likely impact on how your business may show up in future AI answers."
                />
                <div className="mt-7 grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
                  <div className="space-y-4">
                    <div className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-zinc-700">Previous run</p>
                          <p className="mt-1 text-sm text-zinc-500">{previousRunAt}</p>
                        </div>
                        <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-inset ${deltaTone(report.comparison.scoreDelta)}`}>
                          <RefreshCcw className="h-4 w-4" />
                          {report.comparison.scoreDelta > 0 ? "+" : ""}
                          {report.comparison.scoreDelta} points
                        </span>
                      </div>
                      <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        <div className="rounded-[1.2rem] border border-white/80 bg-white/85 p-4">
                          <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Previous</p>
                          <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950">{report.comparison.previousScore}</p>
                        </div>
                        <div className="rounded-[1.2rem] border border-white/80 bg-white/85 p-4">
                          <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Current</p>
                          <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950">{report.comparison.currentScore}</p>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                      <p className="text-sm font-medium text-zinc-900">Observed changes since last run</p>
                      <div className="mt-4 space-y-3">
                        {report.comparison.observedChanges.map((item) => (
                          <div key={item} className="rounded-[1.2rem] border border-white/80 bg-white/85 px-4 py-3 text-sm leading-6 text-zinc-600">
                            {item}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                      <p className="text-sm font-medium text-zinc-900">Signal shifts</p>
                      <div className="mt-4 space-y-3">
                        {report.comparison.snapshotChanges.map((change) => (
                          <div key={change.key} className="rounded-[1.2rem] border border-white/80 bg-white/85 px-4 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm font-medium text-zinc-900">{change.label}</p>
                              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${deltaTone(change.delta)}`}>
                                {change.delta > 0 ? "+" : ""}
                                {change.delta}
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-zinc-500">
                              {change.previous} → {change.current}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                        <p className="text-sm font-medium text-zinc-900">Likely impact on future AI answers</p>
                        <div className="mt-4 space-y-3">
                          {report.comparison.likelyImpact.map((item) => (
                            <div key={item} className="rounded-[1.2rem] border border-white/80 bg-white/85 px-4 py-3 text-sm leading-6 text-zinc-600">
                              {item}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                        <p className="text-sm font-medium text-zinc-900">What still limits how you show up</p>
                        <div className="mt-4 space-y-3">
                          {report.comparison.resolvedBlockers.length ? (
                            <div className="rounded-[1.2rem] border border-emerald-100 bg-emerald-50/80 px-4 py-3 text-sm leading-6 text-emerald-700">
                              Resolved: {report.comparison.resolvedBlockers.join(" · ")}
                            </div>
                          ) : null}
                          {report.comparison.newBlockers.length ? (
                            <div className="rounded-[1.2rem] border border-rose-100 bg-rose-50/80 px-4 py-3 text-sm leading-6 text-rose-700">
                              New: {report.comparison.newBlockers.join(" · ")}
                            </div>
                          ) : null}
                          {!report.comparison.newBlockers.length && !report.comparison.resolvedBlockers.length ? (
                            <div className="rounded-[1.2rem] border border-white/80 bg-white/85 px-4 py-3 text-sm leading-6 text-zinc-600">
                              No major blocker movement was detected since the previous saved run.
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </Surface>
            ) : null}

            <section className="space-y-6">
              <SectionHeading
                eyebrow="Visibility snapshot"
                title="What helps or hurts your LLM visibility"
                description="A compact read on the signals that most affect whether your business is likely to be surfaced and how clearly it may be described."
              />
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {report.snapshot.map((signal) => (
                  <SnapshotCard key={signal.key} signal={signal} />
                ))}
              </div>
            </section>

            <section className="grid gap-6 xl:grid-cols-[1.02fr_0.98fr]">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="How you may show up"
                  title="Likely answer patterns"
                  description={report.reportKind === "blocked" ? "These stay intentionally conservative because the site blocked enough access that deeper answer simulation would be misleading." : report.reportKind === "limited" || report.reportKind === "partial" ? "These are inferred from incomplete public evidence, so confidence is lower than a full report." : "These are inferred sample answer patterns based on the accessible site content. They are not direct captures from closed LLM platforms."}
                />
                <div className="mt-8 grid gap-4">
                  {report.likelyAnswers.map((item) => (
                    <div key={item.key} className="rounded-[1.6rem] border border-zinc-200 bg-zinc-50/80 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                          <MessageSquareQuote className="h-4 w-4 text-sky-600" />
                          {item.label}
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${confidenceTone(item.confidence)}`}>
                          {item.confidence}
                        </span>
                      </div>
                      <p className="mt-3 text-lg font-medium leading-8 text-zinc-950">{item.answer}</p>
                      <p className="mt-3 text-sm leading-6 text-zinc-600">{item.why}</p>
                      {item.evidence.length ? (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {item.evidence.map((evidence) => (
                            <span
                              key={evidence}
                              className="inline-flex items-center rounded-full bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200"
                            >
                              {evidence}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Surface>

              <div className="space-y-6">
                <Surface className="p-6 sm:p-8">
                  <SectionHeading
                    eyebrow="How you may be described"
                    title="What an LLM may infer from your site"
                    description={report.interpretation.confidenceSummary}
                  />
                  <div className="mt-8 grid gap-4">
                    {[
                      { label: "What the business likely is", field: report.interpretation.company },
                      { label: "Who it likely serves", field: report.interpretation.audience },
                      { label: "What it likely does", field: report.interpretation.offering },
                    ].map(({ label, field }) => (
                      <div key={label} className="rounded-[1.6rem] border border-zinc-200 bg-zinc-50/80 p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm font-medium text-zinc-700">{label}</p>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${confidenceTone(field.confidence)}`}>
                            {field.confidence}
                          </span>
                        </div>
                        <p className="mt-3 text-lg font-medium leading-8 text-zinc-950">{field.value}</p>
                        <p className="mt-3 text-sm leading-6 text-zinc-600">{field.note}</p>
                        {field.evidence.length ? (
                          <div className="mt-4 flex flex-wrap gap-2">
                            {field.evidence.map((item) => (
                              <span
                                key={item}
                                className="inline-flex items-center rounded-full bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200"
                              >
                                {item}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </Surface>

                <Surface className="p-6 sm:p-8">
                  <SectionHeading
                    eyebrow="Uncertainty"
                    title="Where the site still leaves room for vague answers"
                    description="These are the current gaps that make likely LLM descriptions less precise."
                  />
                  <div className="mt-6 space-y-3">
                    {report.interpretation.uncertainties.map((uncertainty) => (
                      <div key={uncertainty} className="flex items-start gap-3 rounded-[1.3rem] border border-zinc-200 bg-zinc-50/80 px-4 py-3">
                        <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-zinc-400" />
                        <p className="text-sm leading-6 text-zinc-600">{uncertainty}</p>
                      </div>
                    ))}
                  </div>
                </Surface>
              </div>
            </section>

            <section className="grid gap-6 xl:grid-cols-[1.06fr_0.94fr]">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="Why you may or may not show up"
                  title="What the site currently gives LLMs to work with"
                  description="This section makes the report inspectable, so you can see why an LLM may include you, describe you vaguely, or skip you."
                />
                <div className="mt-8 grid gap-4">
                  {report.evidence.observedSignals.map((signal) => (
                    <div key={signal.key} className="rounded-[1.6rem] border border-zinc-200 bg-zinc-50/80 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-zinc-900">{signal.label}</p>
                          <p className="mt-2 text-sm leading-6 text-zinc-600">{signal.finding}</p>
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${signal.status === "present" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : signal.status === "mixed" ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-rose-50 text-rose-700 ring-rose-200"}`}>
                          {signal.status}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-3 lg:grid-cols-[1.05fr_0.95fr]">
                        <div className="space-y-2">
                          {signal.details.map((detail) => (
                            <div key={detail} className="rounded-[1.15rem] bg-white/90 px-4 py-3 text-sm leading-6 text-zinc-600 ring-1 ring-inset ring-zinc-200">
                              {detail}
                            </div>
                          ))}
                        </div>
                        <div className="space-y-2">
                          {signal.supportingPages.length ? (
                            signal.supportingPages.map((page) => (
                              <a
                                key={page.url}
                                href={page.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-between gap-3 rounded-[1.15rem] bg-white/90 px-4 py-3 text-sm text-zinc-600 ring-1 ring-inset ring-zinc-200 hover:bg-white"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-zinc-900">{page.title}</p>
                                  <p className="truncate text-xs text-zinc-500">{page.pageType}</p>
                                </div>
                                <ChevronRight className="h-4 w-4 flex-none text-zinc-400" />
                              </a>
                            ))
                          ) : (
                            <div className="rounded-[1.15rem] bg-white/90 px-4 py-3 text-sm leading-6 text-zinc-500 ring-1 ring-inset ring-zinc-200">
                              No clear supporting page was captured for this signal.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Surface>

              <div className="space-y-6">
                <Surface className="p-6 sm:p-8">
                  <SectionHeading
                    eyebrow="Supporting evidence"
                    title="What the crawl actually found"
                    description={report.evidence.summary}
                  />
                  <div className="mt-6 space-y-3">
                    {report.evidence.snippets.map((snippet) => (
                      <div key={`${snippet.pageUrl}-${snippet.label}`} className="rounded-[1.3rem] border border-zinc-200 bg-zinc-50/80 p-4">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                          <ScanSearch className="h-4 w-4 text-sky-600" />
                          {snippet.label}
                        </div>
                        <p className="mt-3 text-sm leading-7 text-zinc-600">{snippet.snippet}</p>
                        <a
                          href={snippet.pageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-800"
                        >
                          {snippet.pageUrl}
                          <ChevronRight className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    ))}
                  </div>
                </Surface>

                <Surface className="p-6 sm:p-8">
                  <SectionHeading
                    eyebrow="Missing support"
                    title="What still looks thin"
                    description="These are the gaps most likely to reduce whether you show up and how clearly you are described."
                  />
                  <div className="mt-6 flex flex-wrap gap-2">
                    {report.evidence.missingSignals.length ? (
                      report.evidence.missingSignals.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center rounded-full bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 ring-1 ring-inset ring-rose-200"
                        >
                          {item}
                        </span>
                      ))
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                        No major missing support signal surfaced in the accessible crawl.
                      </span>
                    )}
                  </div>
                </Surface>
              </div>
            </section>

            <section className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="Why visibility may break"
                  title="What still limits how you show up"
                  description="The main issues reducing the likelihood that your business gets surfaced clearly in LLM answers."
                />
                <div className="mt-8 space-y-3">
                  {report.blockers.map((blocker) => (
                    <div key={blocker} className="flex items-start gap-3 rounded-[1.3rem] border border-zinc-200 bg-zinc-50/80 px-4 py-3">
                      <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-zinc-400" />
                      <p className="text-sm leading-6 text-zinc-600">{blocker}</p>
                    </div>
                  ))}
                </div>
              </Surface>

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
                            <p className="mt-2 text-sm leading-6 text-zinc-600">{item.detail}</p>
                            <p className="mt-3 text-xs font-medium uppercase tracking-[0.18em] text-zinc-500">{item.impact}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </Surface>
            </section>

            <section className="grid gap-6 xl:grid-cols-[1.08fr_0.92fr]">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="What to create next"
                  title="Content that can improve how you show up"
                  description="These are the content surfaces most likely to improve likely LLM answer visibility without bloating the product."
                />
                <div className="mt-8 grid gap-4 md:grid-cols-2">
                  {report.opportunities.map((item) => (
                    <div key={item.title} className="rounded-[1.55rem] border border-zinc-200 bg-zinc-50/80 p-5">
                      <div className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                        <Layers3 className="h-4 w-4 text-sky-600" />
                        {item.title}
                      </div>
                      <p className="mt-3 text-sm leading-6 text-zinc-600">{item.detail}</p>
                      <p className="mt-4 text-sm font-medium text-zinc-900">Why it matters</p>
                      <p className="mt-1 text-sm leading-6 text-zinc-600">{item.reason}</p>
                    </div>
                  ))}
                </div>
              </Surface>

              <div className="space-y-6">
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

                <Surface className="p-6 sm:p-8">
                  <SectionHeading
                    eyebrow="Crawl summary"
                    title="Technical credibility for this run"
                    description="A compact summary of what the crawler discovered, analyzed, and skipped."
                  />
                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    {[
                      ["Pages discovered", String(report.crawlSummary.pagesDiscovered)],
                      ["Pages analyzed", String(report.crawlSummary.pagesAnalyzed)],
                      ["Pages skipped", String(report.crawlSummary.pagesSkipped)],
                      ["Page types found", report.crawlSummary.pageTypesFound.join(", ")],
                      ["Sitemap", report.crawlSummary.sitemapStatus],
                      ["Robots", report.crawlSummary.robotsStatus],
                      ["Structured data", report.crawlSummary.structuredDataDetected ? "detected" : "not detected"],
                      ["Proof loop", report.comparison ? "previous run compared" : "first saved run"],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-[1.25rem] border border-zinc-200 bg-zinc-50/80 p-4">
                        <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{label}</p>
                        <p className="mt-2 text-sm leading-6 text-zinc-800">{value}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 space-y-3">
                    {report.crawlSummary.crawlConstraints.length ? (
                      report.crawlSummary.crawlConstraints.map((item) => (
                        <div key={item} className="rounded-[1.2rem] border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-sm leading-6 text-zinc-600">
                          {item}
                        </div>
                      ))
                    ) : (
                      <div className="rounded-[1.2rem] border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-sm leading-6 text-zinc-600">
                        No notable crawl constraints were encountered in this run.
                      </div>
                    )}
                  </div>
                </Surface>

                <Surface className="p-6 sm:p-8">
                  <div className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                    <ShieldCheck className="h-4 w-4 text-sky-600" />
                    Methodology and honesty
                  </div>
                  <div className="mt-6 space-y-3 text-sm leading-6 text-zinc-600">
                    {report.methodology.map((item) => (
                      <div key={item} className="flex items-start gap-3 rounded-[1.2rem] border border-zinc-200 bg-zinc-50/80 px-4 py-3">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-sky-600" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </Surface>
              </div>
            </section>

            <section className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="Pages analyzed"
                  title="Key pages included in the report"
                  description="A lightweight but reliable crawl of the public pages most likely to shape likely LLM answers."
                />
                <div className="mt-6 space-y-3">
                  {report.pagesAnalyzed.map((page) => (
                    <a
                      key={page.url}
                      href={page.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-4 rounded-[1.35rem] border border-zinc-200 bg-zinc-50/80 px-4 py-3 transition hover:bg-white"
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
              </Surface>

              <Surface className="p-6 sm:p-8">
                <SectionHeading
                  eyebrow="Page-type mix"
                  title="How the accessible site is structured"
                  description="A quick read on the public page types the crawl could actually find."
                />
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {report.evidence.pageTypeBreakdown.map((item) => (
                    <div key={item.type} className="rounded-[1.3rem] border border-zinc-200 bg-zinc-50/80 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                          <FileStack className="h-4 w-4 text-sky-600" />
                          {item.type}
                        </div>
                        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200">
                          {item.count}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </Surface>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
