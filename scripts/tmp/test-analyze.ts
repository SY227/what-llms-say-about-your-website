import { analyzeDomain } from '../../src/lib/analyze';

async function main() {
  const domains = process.argv.slice(2);
  for (const domain of domains) {
    const report = await analyzeDomain(domain);
    console.log(JSON.stringify({
      input: domain,
      reportKind: report.reportKind,
      reportMode: report.reportMode,
      crawlStatus: report.crawlStatus,
      verdict: report.summary.verdict,
      explanation: report.summary.explanation,
      accessibilityCaveat: report.accessibilityCaveat,
      primaryFailure: report.primaryFailure,
      browserFallback: {
        attempted: report.browserFallback.attempted,
        succeeded: report.browserFallback.succeeded,
        available: report.browserFallback.available,
        failure: report.browserFallback.failure,
      },
      pagesAnalyzed: report.pagesAnalyzed.length,
    }, null, 2));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
