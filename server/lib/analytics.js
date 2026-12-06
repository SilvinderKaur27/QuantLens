// Direct client for the Flask analytics service (no Express self-calls).
const config = require("../config");
const { retry, isTransient, withTimeout } = require("./resilience");

class AnalyticsError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "AnalyticsError";
    this.status = status;
    this.body = body;
  }
}

function createAnalyticsClient(options = {}) {
  const baseUrl = (options.baseUrl || config.analyticsUrl).replace(/\/$/, "");
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs || config.timeouts.analyticsMs;
  const retryOpts = { ...config.retry, ...(options.retry || {}) };

  async function get(path, params = {}, { timeout = timeoutMs, retries } = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    }
    const url = `${baseUrl}${path}${qs.toString() ? `?${qs}` : ""}`;
    return retry(async () => {
      let res;
      try {
        res = await withTimeout(
          fetchImpl(url, { signal: AbortSignal.timeout(timeout) }), timeout, `analytics ${path}`);
      } catch (e) {
        if (e.name === "TimeoutError" || e.name === "AbortError") throw e;
        const err = new AnalyticsError(`Analytics service unreachable (${e.message})`, 503);
        err.cause = e;
        throw err;
      }
      let body = null;
      try { body = await res.json(); } catch { /* non-JSON error body */ }
      if (!res.ok) {
        throw new AnalyticsError(body?.error || `Analytics returned HTTP ${res.status}`, res.status, body);
      }
      return body;
    }, { ...retryOpts, retries: retries ?? retryOpts.retries, shouldRetry: isTransient });
  }

  const T = (t) => encodeURIComponent(t);
  return {
    baseUrl,
    get,
    health: () => get("/health", {}, { timeout: config.timeouts.healthMs, retries: 0 }),
    prices: (ticker, { range, asOf } = {}) => get("/prices", { ticker, range, as_of: asOf }),
    trend: (ticker, { asOf } = {}) => get("/trend", { ticker, as_of: asOf }),
    outlook: (ticker, { asOf } = {}) => get("/outlook", { ticker, as_of: asOf }),
    options: ({ ticker, strike, days, rate, volatility, dividendYield, asOf }) =>
      get("/options", { ticker, strike, days, rate, volatility, dividend_yield: dividendYield, as_of: asOf }),
    marketRisk: (ticker, { benchmark, asOf } = {}) =>
      get("/marketrisk", { ticker, benchmark: benchmark || config.defaultBenchmark, as_of: asOf }),
    fundamentals: (ticker) => get("/fundamentals", { ticker }),
    news: (ticker, { asOf, days, limit, refresh } = {}) =>
      get("/news", { ticker, as_of: asOf, days, limit, refresh }, { timeout: config.timeouts.newsMs }),
    impliedVol: (params) => get("/impliedvol", params),
    _enc: T,
  };
}

module.exports = { createAnalyticsClient, AnalyticsError };
