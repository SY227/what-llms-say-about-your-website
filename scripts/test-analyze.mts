import { analyzeDomain } from "../src/lib/analyze";

const domains = ["stripe.com", "openai.com", "harborfreight.com", "costco.com", "bad input"];

for (const domain of domains) {
  try {
    const report = await analyzeDomain(domain);
    console.log(JSON.stringify({
      domain,
      reportKind: report.reportKind,
      crawlStatus: report.crawlStatus,
      verdict: report.summary.verdict,
      primaryFailure: report.primaryFailure?.type || null,
      browserFallbackAttempted: report.browserFallback.attempted,
      browserFallbackSucceeded: report.browserFallback.succeeded,
      pages: report.pagesAnalyzed.length,
    }));
  } catch (error) {
    console.error(JSON.stringify({
      domain,
      fatal: error instanceof Error ? error.message : String(error),
    }));
  }
}
