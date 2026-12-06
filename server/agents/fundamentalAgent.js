// Deterministic rule outputs only (no LLM). Thresholds are generic, NOT sector-adjusted.
const { ClaimBuilder, metricRef, result, failed, skipped, cleanMetrics, num } = require("../lib/agentResult");

const NAME = "fundamental";
const pct = (x) => `${(x * 100).toFixed(1)}%`;

const RULES = {
  pe: { low: 15, high: 30 },          // <15 low, 15-30 moderate, >30 high
  pb: { low: 1.5, high: 4 },
  roe: { weak: 0.08, strong: 0.15 },
  roce: { weak: 0.08, strong: 0.15 },
  debtToEquity: { low: 0.5, high: 1.5 },
  netMargin: { weak: 0.05, strong: 0.15 },
  growth: { weak: 0, strong: 0.10 },
};

function band(v, lo, hi) { return v < lo ? "low" : v > hi ? "high" : "moderate"; }
function strength(v, weak, strong) { return v < weak ? "weak" : v >= strong ? "strong" : "moderate"; }

async function runFundamentalAgent(input = {}, services = {}) {
  const ticker = typeof input.ticker === "string" ? input.ticker.trim().toUpperCase() : "";
  if (!ticker) return failed(NAME, "A valid ticker symbol is required.");
  if (input.asOf) {
    return skipped(NAME, "Fundamentals have no point-in-time source; skipped for as-of (historical) analysis.", { ticker });
  }
  try {
    const d = await services.analytics.fundamentals(ticker);
    const M = d.metrics || {};
    const val = (k) => (M[k] && M[k].available ? num(M[k].value) : undefined);
    const metrics = cleanMetrics({
      pe: val("pe"), pb: val("pb"), roe: val("roe"), roce: val("roce"), debtToEquity: val("debtToEquity"),
      grossMargin: val("grossMargin"), operatingMargin: val("operatingMargin"), netMargin: val("netMargin"),
      revenueGrowth: val("revenueGrowth"), earningsGrowth: val("earningsGrowth"),
      fcfTrend: M.freeCashFlowTrend?.available ? M.freeCashFlowTrend.value.trend : undefined,
    });
    const c = new ClaimBuilder(NAME);
    const R = (k) => metricRef(NAME, k);
    const votes = { good: 0, bad: 0 };
    const assessment = {};

    if (metrics.pe !== undefined) {
      const b = band(metrics.pe, RULES.pe.low, RULES.pe.high);
      assessment.valuation = b;
      c.add(`Trailing P/E is ${metrics.pe}${metrics.pb !== undefined ? ` and P/B is ${metrics.pb}` : ""}: valuation looks ${b} on generic thresholds (<${RULES.pe.low} low, >${RULES.pe.high} high; not sector-adjusted).`,
        [R("pe"), ...(metrics.pb !== undefined ? [R("pb")] : [])], b === "high" ? "risk" : "neutral");
      if (b === "high") votes.bad++; else if (b === "low") votes.good++;
    }
    const prof = metrics.roe ?? metrics.roce;
    if (prof !== undefined) {
      const s = strength(prof, RULES.roe.weak, RULES.roe.strong);
      assessment.profitability = s;
      c.add(`${metrics.roe !== undefined ? `ROE is ${pct(metrics.roe)}` : `ROCE is ${pct(metrics.roce)}`}${metrics.netMargin !== undefined ? ` and net margin is ${pct(metrics.netMargin)}` : ""}: profitability is ${s} on generic thresholds (<8% weak, >=15% strong).`,
        [R(metrics.roe !== undefined ? "roe" : "roce"), ...(metrics.netMargin !== undefined ? [R("netMargin")] : [])],
        s === "strong" ? "bullish" : s === "weak" ? "bearish" : "neutral");
      if (s === "strong") votes.good++; else if (s === "weak") votes.bad++;
    }
    if (metrics.debtToEquity !== undefined) {
      const b = band(metrics.debtToEquity, RULES.debtToEquity.low, RULES.debtToEquity.high);
      assessment.leverage = b;
      c.add(`Debt-to-equity is ${metrics.debtToEquity}: leverage is ${b} (<${RULES.debtToEquity.low} low, >${RULES.debtToEquity.high} high).`, [R("debtToEquity")],
        b === "high" ? "bearish" : b === "low" ? "bullish" : "neutral");
      if (b === "high") votes.bad++; else if (b === "low") votes.good++;
    }
    const g = metrics.revenueGrowth ?? metrics.earningsGrowth;
    if (g !== undefined) {
      const s = strength(g, RULES.growth.weak, RULES.growth.strong);
      assessment.growth = s;
      c.add(`${metrics.revenueGrowth !== undefined ? `Revenue growth is ${pct(metrics.revenueGrowth)}` : ""}${metrics.revenueGrowth !== undefined && metrics.earningsGrowth !== undefined ? " and " : ""}${metrics.earningsGrowth !== undefined ? `earnings growth is ${pct(metrics.earningsGrowth)}` : ""} year over year (latest vs prior annual statements).`.replace(/^ and /, ""),
        [R(metrics.revenueGrowth !== undefined ? "revenueGrowth" : "earningsGrowth")],
        s === "strong" ? "bullish" : s === "weak" ? "bearish" : "neutral");
      if (s === "strong") votes.good++; else if (s === "weak") votes.bad++;
    }
    if (metrics.fcfTrend) {
      c.add(`Free cash flow trend over the last annual periods is ${metrics.fcfTrend}.`, [R("fcfTrend")],
        metrics.fcfTrend === "rising" ? "bullish" : metrics.fcfTrend === "falling" ? "bearish" : "neutral");
      if (metrics.fcfTrend === "rising") votes.good++; else if (metrics.fcfTrend === "falling") votes.bad++;
    }
    const overall = (votes.good + votes.bad) === 0 ? "unclear"
      : votes.bad > votes.good ? "weak" : votes.good > votes.bad ? "strong" : "mixed";
    metrics.fundamentalStrength = overall;
    const warnings = [...(d.warnings || []), d.note].filter(Boolean);
    if (!c.findings.length) warnings.push("No fundamental metric was available.");
    return result(NAME, {
      status: c.findings.length ? "completed" : "failed", ticker, findings: c.findings, claims: c.claims,
      metrics, warnings, assessment: { ...assessment, overall }, rules: RULES, source: "analytics /fundamentals",
    });
  } catch (error) {
    return failed(NAME, error, { ticker });
  }
}

module.exports = { runFundamentalAgent, RULES };
