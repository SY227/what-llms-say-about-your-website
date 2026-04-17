import type { FetchFailure, FetchFailureType } from "@/lib/types";

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const ANTIBOT_PATTERNS = [
  /cf-browser-verification|cloudflare/i,
  /access denied/i,
  /verify you are human/i,
  /checking your browser/i,
  /please enable javascript/i,
  /bot detection/i,
  /security check/i,
  /attention required/i,
  /press\s*&\s*hold/i,
  /captcha/i,
  /turnstile/i,
  /perimeterx/i,
  /px-captcha/i,
  /just a moment/i,
  /enable javascript and cookies to continue/i,
];

function createFailure(
  type: FetchFailureType,
  message: string,
  options: Partial<Omit<FetchFailure, "type" | "message">> = {},
): FetchFailure {
  return {
    type,
    message,
    retryable: options.retryable ?? false,
    browserFallbackMayHelp: options.browserFallbackMayHelp ?? false,
    partialReportingPossible: options.partialReportingPossible ?? true,
    statusCode: options.statusCode ?? null,
  };
}

export function classifyFetchFailure(error: unknown, statusCode?: number | null, html?: string): FetchFailure {
  if (statusCode === 401) {
    return createFailure("unauthorized_401", "The site requires authorization from this environment.", {
      statusCode,
      browserFallbackMayHelp: false,
    });
  }
  if (statusCode === 403) {
    return createFailure("blocked_403", "The site blocked lightweight crawl access from this environment.", {
      statusCode,
      browserFallbackMayHelp: true,
    });
  }
  if (statusCode === 404) {
    return createFailure("not_found_404", "The requested page was not found.", {
      statusCode,
      browserFallbackMayHelp: false,
    });
  }
  if (statusCode === 429) {
    return createFailure("rate_limited_429", "The site rate-limited requests from this environment.", {
      statusCode,
      retryable: true,
      browserFallbackMayHelp: true,
    });
  }

  const message = error instanceof Error ? error.message : String(error || "Unknown error");
  if (/timeout|abort/i.test(message)) {
    return createFailure("timeout", "The request timed out before the page responded.", {
      retryable: true,
      browserFallbackMayHelp: true,
    });
  }
  if (/redirect/i.test(message)) {
    return createFailure("redirect_loop", "The site appears to be stuck in a redirect loop.", {
      browserFallbackMayHelp: false,
    });
  }
  if (/dns|getaddrinfo|enotfound/i.test(message)) {
    return createFailure("dns_failure", "The domain could not be resolved from this environment.", {
      browserFallbackMayHelp: false,
      partialReportingPossible: false,
    });
  }
  if (/ssl|tls|certificate/i.test(message)) {
    return createFailure("tls_failure", "A TLS or certificate issue prevented access.", {
      browserFallbackMayHelp: false,
    });
  }
  if (/connect|socket|network|econnreset|refused/i.test(message)) {
    return createFailure("connection_failure", "A connection failure prevented access.", {
      retryable: true,
      browserFallbackMayHelp: false,
    });
  }

  if (html) {
    const normalizedHtml = html.slice(0, 5000);
    if (ANTIBOT_PATTERNS.some((pattern) => pattern.test(normalizedHtml))) {
      return createFailure("blocked_403", "The page appears to be an anti-bot interstitial rather than the real site content.", {
        statusCode,
        browserFallbackMayHelp: true,
      });
    }
  }

  return createFailure("unknown_fetch_error", message || "The page could not be fetched from this environment.", {
    statusCode,
    retryable: Boolean(statusCode ? RETRYABLE_STATUS.has(statusCode) : false),
    browserFallbackMayHelp: true,
  });
}

export function detectAntibotInterstitial(html: string): boolean {
  const sample = html.slice(0, 5000);
  return ANTIBOT_PATTERNS.some((pattern) => pattern.test(sample));
}

export function createInvalidDomainFailure(): FetchFailure {
  return createFailure("unknown_fetch_error", "Enter a valid domain like acme.com or notion.so.", {
    browserFallbackMayHelp: false,
    partialReportingPossible: false,
  });
}

export function createEmptyHtmlFailure(message = "The page returned empty HTML.", statusCode?: number | null): FetchFailure {
  return createFailure("empty_html", message, {
    statusCode,
    browserFallbackMayHelp: true,
  });
}

export function createThinHtmlFailure(message = "The homepage HTML was too thin or JS-heavy for a strong lightweight crawl."): FetchFailure {
  return createFailure("js_heavy_or_thin_html", message, {
    browserFallbackMayHelp: true,
  });
}
