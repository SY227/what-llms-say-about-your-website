import { classifyFetchFailure, detectAntibotInterstitial } from "@/lib/failure-classification";
import type { BrowserFallbackResult, FetchFailure } from "@/lib/types";

function unavailable(notes: string[], failure?: FetchFailure | null): BrowserFallbackResult {
  return {
    attempted: false,
    available: false,
    succeeded: false,
    notes,
    failure: failure || null,
  };
}

export async function attemptBrowserFallback(url: string): Promise<BrowserFallbackResult> {
  try {
    const playwright = await import("playwright").catch(() => null);
    if (!playwright?.chromium) {
      return unavailable(["Browser fallback is not installed in this environment."], null);
    }

    const browser = await playwright.chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
        locale: "en-US",
      });
      const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForTimeout(1500);
      const html = await page.content();

      const statusCode = response?.status() ?? null;
      const blockedInterstitial = detectAntibotInterstitial(html);
      const succeeded = Boolean(html && html.length > 500) && !blockedInterstitial && (!statusCode || statusCode < 400);

      return {
        attempted: true,
        available: true,
        succeeded,
        html,
        finalUrl: page.url(),
        notes: response ? [`Browser fallback loaded ${response.status()} ${response.statusText()}.`] : ["Browser fallback loaded without a main-document response object."],
        failure: succeeded ? null : classifyFetchFailure(new Error(blockedInterstitial ? "Anti-bot interstitial detected during browser fallback." : "Browser fallback did not recover a usable page."), statusCode, html),
      };
    } finally {
      await browser.close();
    }
  } catch (error) {
    return {
      attempted: true,
      available: true,
      succeeded: false,
      notes: [error instanceof Error ? error.message : "Browser fallback failed."],
      failure: classifyFetchFailure(error),
    };
  }
}
