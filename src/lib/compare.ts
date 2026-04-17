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
      observedChanges.push(signal.finding);
      continue;
    }

    if (prior.finding !== signal.finding || prior.status !== signal.status) {
      observedChanges.push(signal.finding);
    }
  }

  const faqPrior = previous.evidenceSummary.observedSignals.find((item) => item.key === "faq-coverage")?.finding;
  const faqCurrent = current.evidence.observedSignals.find((item) => item.key === "faq-coverage")?.finding;
  if (faqPrior !== faqCurrent && faqCurrent) {
    likelyImpact.push("Your site now gives LLMs better support for direct buyer-question answers.");
  }

  const comparePrior = previous.evidenceSummary.observedSignals.find((item) => item.key === "comparison-language")?.finding;
  const compareCurrent = current.evidence.observedSignals.find((item) => item.key === "comparison-language")?.finding;
  if (comparePrior !== compareCurrent && compareCurrent) {
    likelyImpact.push("You may be more likely to show up in recommendation and alternatives answers.");
  }

  const pricingPrior = previous.evidenceSummary.observedSignals.find((item) => item.key === "pricing-language")?.finding;
  const pricingCurrent = current.evidence.observedSignals.find((item) => item.key === "pricing-language")?.finding;
  if (pricingPrior !== pricingCurrent && pricingCurrent) {
    likelyImpact.push("Buyer-intent answers may describe your business more concretely because commercial context improved.");
  }

  const scoreDelta = current.summary.score - previous.summaryScore;
  const topShift = snapshotChanges[0];
  if (topShift && Math.abs(topShift.delta) >= 3) {
    likelyImpact.unshift(
      `${topShift.label} is ${deltaLabel(topShift.delta)}, which should change how clearly your business can be surfaced and described.`,
    );
  }

  if (!observedChanges.length) {
    observedChanges.push("No major evidence shifts were detected between the last saved run and this one.");
  }

  if (!likelyImpact.length) {
    likelyImpact.push("Your likely LLM visibility looks broadly similar to the previous run.");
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
