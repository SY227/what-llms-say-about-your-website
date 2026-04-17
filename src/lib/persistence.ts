import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { SnapshotRecord, VisibilityReport } from "@/lib/types";

const SNAPSHOT_DIR = path.join(process.cwd(), "data", "snapshots");
const SNAPSHOT_VERSION = 1;

function sanitizeDomain(domain: string): string {
  return domain.toLowerCase().replace(/[^a-z0-9.-]/g, "-");
}

function getSnapshotPath(domain: string): string {
  return path.join(SNAPSHOT_DIR, `${sanitizeDomain(domain)}.json`);
}

function persistenceDisabledReason(): string | null {
  if (process.env.DISABLE_LOCAL_SNAPSHOTS === "1") {
    return "Local snapshot persistence is disabled by configuration.";
  }

  if (process.env.VERCEL === "1") {
    return "History compare is unavailable in this deployment environment.";
  }

  return null;
}

export function getPersistenceAvailability(): { enabled: boolean; reason: string | null } {
  const reason = persistenceDisabledReason();
  return {
    enabled: !reason,
    reason,
  };
}

async function ensureSnapshotDir() {
  await mkdir(SNAPSHOT_DIR, { recursive: true });
}

export async function loadSnapshots(domain: string): Promise<SnapshotRecord[]> {
  if (!getPersistenceAvailability().enabled) {
    return [];
  }

  try {
    const raw = await readFile(getSnapshotPath(domain), "utf8");
    const parsed = JSON.parse(raw) as SnapshotRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadLatestSnapshot(domain: string): Promise<SnapshotRecord | null> {
  if (!getPersistenceAvailability().enabled) {
    return null;
  }

  const snapshots = await loadSnapshots(domain);
  return snapshots.length ? snapshots[snapshots.length - 1] : null;
}

export function createSnapshotRecord(report: VisibilityReport): SnapshotRecord {
  return {
    version: SNAPSHOT_VERSION,
    domain: report.domain,
    analyzedAt: report.analyzedAt,
    summaryScore: report.summary.score,
    snapshot: report.snapshot,
    blockers: report.blockers,
    recommendations: report.recommendations,
    evidenceSummary: {
      summary: report.evidence.summary,
      missingSignals: report.evidence.missingSignals,
      observedSignals: report.evidence.observedSignals.map((signal) => ({
        key: signal.key,
        finding: signal.finding,
        status: signal.status,
      })),
    },
    crawlSummary: report.crawlSummary,
    crawlStatus: report.crawlStatus,
    reportKind: report.reportKind,
  };
}

export async function saveSnapshot(report: VisibilityReport): Promise<void> {
  if (!getPersistenceAvailability().enabled) {
    return;
  }

  await ensureSnapshotDir();
  const snapshots = await loadSnapshots(report.domain);
  snapshots.push(createSnapshotRecord(report));
  await writeFile(getSnapshotPath(report.domain), JSON.stringify(snapshots, null, 2), "utf8");
}
