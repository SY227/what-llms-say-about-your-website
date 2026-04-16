import type { ComparisonSummary, SnapshotRecord, VisibilityReport } from "@/lib/types";

function normalizeText(value: string): string {
  return value.toLowerCase().trim();
}

function deltaLabel(delta: number): string {
  if (delta >= 8) return "materially stronger";
  if (delta >= 3) return "slightly stronger";
  if (delta <= -8) return "materially weaker";
  if (delta <= -3) return "slightly weaker";
  return "largely unchanged";
}

export function compareWithPrevious(
  previous: SnapshotRecord | null,
  current: VisibilityReport,
): ComparisonSummary | null {
  if (!previous) {
    return null;
  }

  const previousSnapshotMap = new Map(previous.snapshot.map((item) => [item.key, item]));
  const snapshotChanges = current.snapshot
    .map((item) => {
      const prior = previousSnapshotMap.get(item.key);
      if (!prior) return null;
      return {
        key: item.key,
        label: item.label,
        previous: prior.score,
        current: item.score,
        delta: item.score - prior.score,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const previousBlockers = new Set(previous.blockers.map(normalizeText));
  const currentBlockers = new Set(current.blockers.map(normalizeText));

  const resolvedBlockers = previous.blockers.filter((blocker) => !currentBlockers.has(normalizeText(blocker)));
  const newBlockers = current.blockers.filter((blocker) => !previousBlockers.has(normalizeText(blocker)));

  const previousObserved = new Map(previous.evidenceSummary.observedSignals.map((item) => [item.key, item]));
  const observedChanges: string[] = [];
  const likelyImpact: string[] = [];

  for (const signal of current.evidence.observedSignals) {
    const prior = previousObserved.get(signal.key);
    if (!prior) {
      observedChanges.push(`Observed: ${signal.finding}`);
      continue;
    }

    if (prior.finding !== signal.finding || prior.status !== signal.status) {
      observedChanges.push(`Observed: ${signal.finding}`);
    }
  }

  const faqPrior = previous.evidenceSummary.observedSignals.find((item) => item.key === "faq-coverage")?.finding;
  const faqCurrent = current.evidence.observedSignals.find((item) => item.key === "faq-coverage")?.finding;
  if (faqPrior !== faqCurrent && faqCurrent) {
    likelyImpact.push("Likely impact: stronger citation readiness for buyer-intent and implementation questions.");
  }

  const comparePrior = previous.evidenceSummary.observedSignals.find((item) => item.key === "comparison-language")?.finding;
  const compareCurrent = current.evidence.observedSignals.find((item) => item.key === "comparison-language")?.finding;
  if (comparePrior !== compareCurrent && compareCurrent) {
    likelyImpact.push("Likely impact: better coverage for alternatives and vendor-comparison answers.");
  }

  const recommendationShift = [
    ...current.recommendations.fixNow.map((item) => item.title),
    ...current.recommendations.next.map((item) => item.title),
  ].filter((title) => {
    const previousTitles = [
      ...previous.recommendations.fixNow.map((item) => item.title),
      ...previous.recommendations.next.map((item) => item.title),
      ...previous.recommendations.later.map((item) => item.title),
    ];
    return !previousTitles.includes(title);
  });

  const scoreDelta = current.summary.score - previous.summaryScore;
  const topShift = snapshotChanges[0];
  if (topShift && Math.abs(topShift.delta) >= 3) {
    likelyImpact.unshift(
      `Likely impact: ${topShift.label} is ${deltaLabel(topShift.delta)}, which should change how confidently the site can be summarized.`,
    );
  }

  if (!observedChanges.length) {
    observedChanges.push("Observed: no major evidence shifts were detected between the last saved run and this one.");
  }

  if (!likelyImpact.length) {
    likelyImpact.push("Likely impact: answer-engine readiness looks broadly similar to the previous run.");
  }

  return {
    previousRunAt: previous.analyzedAt,
    previousScore: previous.summaryScore,
    currentScore: current.summary.score,
    scoreDelta,
    snapshotChanges: snapshotChanges.slice(0, 6),
    resolvedBlockers: resolvedBlockers.slice(0, 4),
    newBlockers: newBlockers.slice(0, 4),
    observedChanges: observedChanges.slice(0, 5),
    likelyImpact: likelyImpact.slice(0, 4),
    recommendationShift: recommendationShift.slice(0, 4),
  };
}
