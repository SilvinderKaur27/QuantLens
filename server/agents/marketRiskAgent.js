const { ClaimBuilder, metricRef, result, failed, cleanMetrics, num } = require("../lib/agentResult");
const config = require("../config");

const NAME = "marketRisk";
const pct = (x) => `${(x * 100).toFixed(2)}%`;

async function runMarketRiskAgent(input = {}, services = {}) {
  const ticker = typeof input.ticker === "string" ? input.ticker.trim().toUpperCase() : "";
  const benchmark = input.marketTicker || input.benchmarkTicker || config.defaultBenchmark;
  if (!ticker) return failed(NAME, "A valid ticker symbol is required.");
  try {
    const d = await services.analytics.marketRisk(ticker, { benchmark, asOf: input.asOf });
    const m = d.metrics || {};
    const bo = d.benchmarkOutlook || {};
    const metrics = cleanMetrics({
      benchmark, beta: num(m.beta), correlation: num(m.correlation),
      stockVolatility: num(m.stockVolatility), benchmarkVolatility: num(m.benchmarkVolatility),
      volatilityRatio: num(m.volatilityRatio),
      relative20d: num(m.relative_20d), relative60d: num(m.relative_60d),
      stockReturn20d: num(m.stock_ret_20d), benchmarkReturn20d: num(m.bench_ret_20d),
      direction20d: m.direction20d, windowSessions: num(m.windowSessions),
      benchmarkOutlookLabel: bo.label, benchmarkOutlookScore: bo.score ?? undefined,
      benchmarkRsi: num(d.benchmarkTrend?.rsi), benchmarkPriceVsSma50: d.benchmarkTrend?.priceVsSma50,
    });
    const c = new ClaimBuilder(NAME);
    const R = (k) => metricRef(NAME, k);
    if (metrics.beta !== undefined) c.add(`Beta versus ${benchmark} over ${metrics.windowSessions} sessions is ${metrics.beta} with correlation ${metrics.correlation}.`, [R("beta"), R("correlation")], metrics.beta > 1.2 ? "risk" : "neutral");
    if (metrics.relative20d !== undefined) c.add(`Over 20 sessions the stock returned ${pct(metrics.stockReturn20d)} versus ${pct(metrics.benchmarkReturn20d)} for the benchmark (relative ${pct(metrics.relative20d)}).`, [R("stockReturn20d"), R("benchmarkReturn20d"), R("relative20d")], metrics.relative20d > 0 ? "bullish" : metrics.relative20d < 0 ? "bearish" : "neutral");
    if (metrics.volatilityRatio !== undefined) c.add(`Stock volatility is ${pct(metrics.stockVolatility)} annualised versus ${pct(metrics.benchmarkVolatility)} for the benchmark (ratio ${metrics.volatilityRatio}).`, [R("stockVolatility"), R("benchmarkVolatility"), R("volatilityRatio")], metrics.volatilityRatio > 1.5 ? "risk" : "neutral");
    if (metrics.direction20d) c.add(metrics.direction20d === "agree" ? "Stock and benchmark moved in the same direction over 20 sessions." : "Stock and benchmark moved in opposite directions over 20 sessions.", [R("direction20d")], metrics.direction20d === "agree" ? "neutral" : "risk");
    if (bo.label) c.add(`Benchmark indicator outlook is ${bo.label}${bo.score != null ? ` (alignment ${bo.score}/100, heuristic)` : " (no score)"}.`, [R("benchmarkOutlookLabel")], bo.label === "Bullish" ? "bullish" : bo.label === "Bearish" ? "bearish" : "neutral");
    const warnings = [];
    if (d.stale) warnings.push("Price data is stale (served from cache after a fetch failure).");
    if (!c.findings.length) warnings.push("No usable market-risk metrics were returned.");
    return result(NAME, {
      status: c.findings.length ? "completed" : "failed", benchmarkTicker: benchmark,
      findings: c.findings, claims: c.claims, metrics, warnings, benchmarkOutlook: bo,
      stale: !!d.stale, source: "analytics /marketrisk",
    });
  } catch (error) {
    return failed(NAME, error, { benchmarkTicker: benchmark });
  }
}

module.exports = { runMarketRiskAgent };
