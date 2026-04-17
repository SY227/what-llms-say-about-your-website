import { crawlDomain } from '../../src/lib/crawl';

async function main() {
  const domains = process.argv.slice(2);
  for (const domain of domains) {
    const result = await crawlDomain(domain);
    console.log(JSON.stringify({
      input: domain,
      status: result.status,
      nextBestMode: result.nextBestMode,
      primaryFailure: result.primaryFailure,
      browserFallback: result.browserFallback,
      pagesAnalyzed: result.summary.pagesAnalyzed,
      robotsStatus: result.summary.robotsStatus,
      sitemapStatus: result.summary.sitemapStatus,
      attempts: result.fetchAttempts.map((a) => ({ url: a.url, ok: a.ok, statusCode: a.statusCode, failure: a.failure?.type })),
    }, null, 2));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
