"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Compass,
  Globe,
  Layers3,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import type { SignalScore, VisibilityReport } from "@/lib/types";

const EXAMPLES = ["stripe.com", "notion.so", "linear.app"];
const LOADING_STEPS = [
  "Inspecting site",
  "Mapping key pages",
  "Interpreting positioning",
  "Assessing citation readiness",
  "Prioritizing improvements",
];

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
  if (confidence === "High") return "text-emerald-700";
  if (confidence === "Medium") return "text-amber-700";
  return "text-rose-700";
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">{eyebrow}</p>
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">{title}</h2>
        <p className="max-w-2xl text-sm leading-6 text-zinc-600 sm:text-base">{description}</p>
      </div>
    </div>
  );
}

function SnapshotCard({ signal }: { signal: SignalScore }) {
  const tone = scoreTone(signal.score);

  return (
    <div className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-zinc-600">{signal.label}</p>
          <p className={`mt-2 text-3xl font-semibold tracking-tight ${tone.text}`}>{signal.score}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${tone.badge}`}>
          {signal.status}
        </span>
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
  const [stepIndex, setStepIndex] = useState(0);
  const [report, setReport] = useState<VisibilityReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loading) return;

    const interval = window.setInterval(() => {
      setStepIndex((current) => (current + 1) % LOADING_STEPS.length);
    }, 1300);

    return () => window.clearInterval(interval);
  }, [loading]);

  useEffect(() => {
    if (!report) return;

    const timer = window.setTimeout(() => {
      reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);

    return () => window.clearTimeout(timer);
  }, [report]);

  const analyzedAt = useMemo(() => {
    if (!report?.analyzedAt) return null;

    return new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(report.analyzedAt));
  }, [report?.analyzedAt]);

  const recommendationGroups = report
    ? [
        { bucket: "Fix now", items: report.recommendations.fixNow },
        { bucket: "Next", items: report.recommendations.next },
        { bucket: "Later", items: report.recommendations.later },
      ]
    : [];

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const value = domain.trim();
    if (!value) {
      setError("Enter a domain like stripe.com.");
      return;
    }

    setLoading(true);
    setStepIndex(0);
    setError(null);
    setReport(null);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ domain: value }),
      });

      const data = (await response.json()) as { report?: VisibilityReport; error?: string };

      if (!response.ok || !data.report) {
        throw new Error(data.error || "The analysis did not complete.");
      }

      setReport(data.report);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.96),_rgba(244,244,245,0.92),_rgba(244,244,245,1))]">
      <div className="absolute inset-x-0 top-0 -z-10 h-[32rem] bg-[radial-gradient(circle_at_top,_rgba(15,23,42,0.06),_transparent_58%)]" />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-20 px-6 py-8 sm:px-8 lg:px-10 lg:py-10">
        <section className="overflow-hidden rounded-[2rem] border border-white/70 bg-white/82 px-6 py-8 shadow-[0_20px_70px_rgba(15,23,42,0.06)] backdrop-blur xl:px-10 xl:py-10">
          <div className="grid gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:items-end">
            <div className="max-w-3xl space-y-8">
              <div className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-700 ring-1 ring-inset ring-zinc-200">
                <Compass className="h-3.5 w-3.5" />
                AI visibility diagnostic
              </div>

              <div className="space-y-5">
                <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.04em] text-zinc-950 sm:text-5xl lg:text-6xl">
                  See how answer engines interpret your domain.
                </h1>
                <p className="max-w-2xl text-base leading-7 text-zinc-600 sm:text-lg">
                  Check how clearly your site communicates what it is, who it serves, and how citation-ready it feels,
                  then get a sharp action plan for what to fix first.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="rounded-[1.75rem] border border-zinc-200 bg-white p-2 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-[1.2rem] px-4 py-3 text-zinc-500">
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
                      className="inline-flex items-center justify-center gap-2 rounded-[1.2rem] bg-zinc-950 px-5 py-3.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {loading ? "Analyzing" : "Analyze domain"}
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

                <p className="text-sm leading-6 text-zinc-500">
                  Uses accessible public pages and an LLM synthesis layer. It does not claim direct reads from closed AI
                  platforms.
                </p>
              </form>

              {error ? (
                <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
                  <p>{error}</p>
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <div className="rounded-[1.8rem] border border-zinc-200/80 bg-zinc-50 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
                <div className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                  <Radar className="h-4 w-4" />
                  What gets assessed
                </div>
                <div className="mt-4 grid gap-3 text-sm text-zinc-600">
                  {[
                    "Brand and category clarity",
                    "Citation readiness across key pages",
                    "Trust, proof, and structured signals",
                    "Concrete fixes for better answer-engine visibility",
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-zinc-400" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[1.8rem] border border-zinc-200/80 bg-zinc-950 p-5 text-white shadow-[0_16px_40px_rgba(15,23,42,0.12)]">
                <div className="flex items-center gap-2 text-sm font-medium text-zinc-300">
                  <Sparkles className="h-4 w-4" />
                  Report style
                </div>
                <div className="mt-6 space-y-4">
                  <div>
                    <p className="text-4xl font-semibold tracking-tight">74</p>
                    <p className="mt-2 max-w-xs text-sm leading-6 text-zinc-300">
                      Understandable, but not yet consistently citation-ready.
                    </p>
                  </div>
                  <div className="grid gap-3 rounded-2xl bg-white/6 p-4 text-sm text-zinc-200">
                    <div className="flex items-center justify-between">
                      <span>Brand clarity</span>
                      <span>82</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Citation readiness</span>
                      <span>61</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Trust signals</span>
                      <span>68</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {loading ? (
          <section className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)] sm:p-8">
            <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">In progress</p>
                <h2 className="text-3xl font-semibold tracking-tight text-zinc-950">Running the diagnostic</h2>
                <p className="max-w-lg text-sm leading-6 text-zinc-600 sm:text-base">
                  Calm, lightweight crawl first. Then we synthesize the accessible evidence into an executive-friendly read.
                </p>
              </div>
              <div className="space-y-3 rounded-[1.75rem] bg-zinc-50 p-5 ring-1 ring-inset ring-zinc-200">
                {LOADING_STEPS.map((step, index) => {
                  const active = index === stepIndex;
                  const complete = index < stepIndex;
                  return (
                    <div
                      key={step}
                      className={`flex items-center gap-3 rounded-2xl px-3 py-3 transition ${
                        active ? "bg-white shadow-sm ring-1 ring-inset ring-zinc-200" : ""
                      }`}
                    >
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                          complete
                            ? "bg-emerald-100 text-emerald-700"
                            : active
                              ? "bg-zinc-900 text-white"
                              : "bg-zinc-200 text-zinc-500"
                        }`}
                      >
                        {complete ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-zinc-900">{step}</p>
                        <p className="text-xs text-zinc-500">
                          {active ? "Current step" : complete ? "Completed" : "Queued"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ) : null}

        {report ? (
          <div ref={reportRef} className="space-y-8 pb-16">
            <section className="overflow-hidden rounded-[2rem] border border-zinc-200 bg-white shadow-[0_20px_60px_rgba(15,23,42,0.05)]">
              <div className="grid gap-0 lg:grid-cols-[0.78fr_1.22fr]">
                <div className="border-b border-zinc-200 bg-zinc-950 px-6 py-8 text-white lg:border-b-0 lg:border-r lg:px-8">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400">Top summary</p>
                  <div className="mt-6 flex items-end gap-4">
                    <p className="text-7xl font-semibold tracking-[-0.05em]">{report.summary.score}</p>
                    <p className="pb-3 text-sm text-zinc-300">AI visibility readiness</p>
                  </div>
                  <p className="mt-6 max-w-sm text-lg leading-8 text-zinc-100">{report.summary.verdict}</p>
                  <p className="mt-3 max-w-sm text-sm leading-6 text-zinc-400">{report.summary.explanation}</p>
                </div>

                <div className="px-6 py-8 lg:px-8">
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

                  <div className="mt-8 grid gap-4 md:grid-cols-3">
                    {report.snapshot.slice(0, 3).map((signal) => (
                      <div key={signal.key} className="rounded-3xl bg-zinc-50 p-5 ring-1 ring-inset ring-zinc-200">
                        <p className="text-sm text-zinc-600">{signal.label}</p>
                        <p className={`mt-2 text-3xl font-semibold tracking-tight ${scoreTone(signal.score).text}`}>
                          {signal.score}
                        </p>
                        <p className="mt-3 text-sm leading-6 text-zinc-600">{signal.detail}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 rounded-3xl border border-zinc-200 bg-zinc-50 p-5">
                    <p className="text-sm leading-6 text-zinc-600">{report.sourceNote}</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-6">
              <SectionHeading
                eyebrow="Visibility snapshot"
                title="Where the domain looks strong or weak"
                description="A compact read on the signals that most affect how easily answer engines can interpret and cite the site."
              />
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {report.snapshot.map((signal) => (
                  <SnapshotCard key={signal.key} signal={signal} />
                ))}
              </div>
            </section>

            <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
              <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.04)] sm:p-8">
                <SectionHeading
                  eyebrow="Interpretation"
                  title="How AI likely interprets your domain"
                  description="This is the inferred read a modern model is likely to form from the pages we could access."
                />
                <div className="mt-8 grid gap-4">
                  {[
                    ["What the company likely is", report.interpretation.company.value, report.interpretation.company.confidence, report.interpretation.company.note],
                    ["Who it likely serves", report.interpretation.audience.value, report.interpretation.audience.confidence, report.interpretation.audience.note],
                    ["What it likely does", report.interpretation.offering.value, report.interpretation.offering.confidence, report.interpretation.offering.note],
                  ].map(([label, value, confidence, note]) => (
                    <div key={String(label)} className="rounded-3xl bg-zinc-50 p-5 ring-1 ring-inset ring-zinc-200">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm font-medium text-zinc-700">{label}</p>
                        <span className={`text-sm font-medium ${confidenceTone(String(confidence))}`}>{confidence}</span>
                      </div>
                      <p className="mt-3 text-lg font-medium leading-8 text-zinc-950">{value}</p>
                      <p className="mt-3 text-sm leading-6 text-zinc-600">{note}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.04)] sm:p-8">
                  <SectionHeading
                    eyebrow="Confidence"
                    title="Where the model is confident vs unsure"
                    description={report.interpretation.confidenceSummary}
                  />
                  <div className="mt-6 space-y-3">
                    {report.interpretation.uncertainties.map((uncertainty) => (
                      <div key={uncertainty} className="flex items-start gap-3 rounded-2xl bg-zinc-50 px-4 py-3 ring-1 ring-inset ring-zinc-200">
                        <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-zinc-400" />
                        <p className="text-sm leading-6 text-zinc-600">{uncertainty}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.04)] sm:p-8">
                  <SectionHeading
                    eyebrow="Evidence"
                    title="Pages included in the diagnostic"
                    description="A deliberately lightweight crawl of high-value public pages."
                  />
                  <div className="mt-6 space-y-3">
                    {report.pagesAnalyzed.map((page) => (
                      <a
                        key={page.url}
                        href={page.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-4 rounded-2xl bg-zinc-50 px-4 py-3 transition hover:bg-zinc-100"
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
            </section>

            <section className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
              <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.04)] sm:p-8">
                <SectionHeading
                  eyebrow="Blockers"
                  title="Why the site may or may not surface well"
                  description="The main issues reducing clarity, citation potential, or confidence in the accessible content."
                />
                <div className="mt-8 space-y-3">
                  {report.blockers.map((blocker) => (
                    <div key={blocker} className="flex items-start gap-3 rounded-2xl bg-zinc-50 px-4 py-3 ring-1 ring-inset ring-zinc-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-zinc-400" />
                      <p className="text-sm leading-6 text-zinc-600">{blocker}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.04)] sm:p-8">
                <SectionHeading
                  eyebrow="What to fix first"
                  title="A concrete action plan"
                  description="Short, operational recommendations ordered by likely impact on AI visibility and citation readiness."
                />
                <div className="mt-8 grid gap-5 lg:grid-cols-3">
                  {recommendationGroups.map((group) => (
                    <div key={group.bucket} className="rounded-3xl bg-zinc-50 p-4 ring-1 ring-inset ring-zinc-200">
                      <p className="text-sm font-semibold text-zinc-900">{group.bucket}</p>
                      <div className="mt-4 space-y-3">
                        {group.items.map((item) => (
                          <div key={item.title} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-inset ring-zinc-200">
                            <p className="text-sm font-medium text-zinc-950">{item.title}</p>
                            <p className="mt-2 text-sm leading-6 text-zinc-600">{item.detail}</p>
                            <p className="mt-3 text-xs font-medium uppercase tracking-[0.18em] text-zinc-500">{item.impact}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="grid gap-6 xl:grid-cols-[1.08fr_0.92fr]">
              <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.04)] sm:p-8">
                <SectionHeading
                  eyebrow="Citation-ready opportunities"
                  title="Content worth creating or improving"
                  description="These are the most leverage-heavy content formats for better answer-engine visibility."
                />
                <div className="mt-8 grid gap-4 md:grid-cols-2">
                  {report.opportunities.map((item) => (
                    <div key={item.title} className="rounded-3xl bg-zinc-50 p-5 ring-1 ring-inset ring-zinc-200">
                      <div className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                        <Layers3 className="h-4 w-4" />
                        {item.title}
                      </div>
                      <p className="mt-3 text-sm leading-6 text-zinc-600">{item.detail}</p>
                      <p className="mt-4 text-sm font-medium text-zinc-900">Why it matters</p>
                      <p className="mt-1 text-sm leading-6 text-zinc-600">{item.reason}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                {report.competitors && report.competitors.length ? (
                  <div className="rounded-[2rem] border border-zinc-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.04)] sm:p-8">
                    <SectionHeading
                      eyebrow="Optional lens"
                      title="Likely peers"
                      description="Only included when the category appears clear enough to infer a comparison set."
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
                  </div>
                ) : null}

                <div className="rounded-[2rem] border border-zinc-200 bg-zinc-950 p-6 text-white shadow-[0_18px_40px_rgba(15,23,42,0.14)] sm:p-8">
                  <div className="flex items-center gap-2 text-sm font-medium text-zinc-300">
                    <ShieldCheck className="h-4 w-4" />
                    Methodology and honesty
                  </div>
                  <div className="mt-6 space-y-3 text-sm leading-6 text-zinc-300">
                    {report.methodology.map((item) => (
                      <div key={item} className="flex items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-zinc-500" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
