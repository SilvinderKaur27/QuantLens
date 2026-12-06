// Deterministic conflict rules. Disagreements are reported, never averaged away.
// Each rule needs metrics from completed agents; a rule whose inputs are missing does not fire.
const THRESHOLDS = {
  highVolatility: 0.35,        // annualised stock volatility
  highVolRatio: 1.5,           // stock vol / benchmark vol
  largeCallDownsidePct: 50,    // long-call premium loss (%) in the largest down scenario
};

const ref = (agent, key) => ({ type: "metric", ref: `${agent}.metrics.${key}` });
const claimIdsFor = (agent, predicate) =>
  (agent?.claims || []).filter(predicate).map((c) => c.id);

function detectConflicts(agents = [], opts = {}) {
  const t = { ...THRESHOLDS, ...(opts.thresholds || {}) };
  const by = Object.fromEntries(agents.filter((a) => a && a.status !== "failed" && a.status !== "skipped").map((a) => [a.agentName, a]));
  const tech = by.technical?.metrics || {};
  const mkt = by.marketRisk?.metrics || {};
  const opt = by.riskScenario?.metrics || {};
  const fund = by.fundamental?.metrics || {};
  const news = by.news?.metrics || {};
  const label = tech.outlookLabel;
  const out = [];
  const push = (id, severity, agentNames, description, evidence, claimIds = []) =>
    out.push({ id, severity, agents: agentNames, description, evidence, claimIds });

  if (label === "Bullish" && tech.rsi > 70) {
    push("trend_bullish_vs_rsi_overbought", "medium", ["technical"],
      `Technical outlook is Bullish but RSI is ${tech.rsi} (above 70, overbought): momentum may be stretched.`,
      [ref("technical", "outlookLabel"), ref("technical", "rsi")], claimIdsFor(by.technical, (c) => /RSI|outlook/i.test(c.text)));
  }
  if (label === "Bearish" && tech.rsi < 30) {
    push("trend_bearish_vs_rsi_oversold", "medium", ["technical"],
      `Technical outlook is Bearish but RSI is ${tech.rsi} (below 30, oversold): selling may be stretched.`,
      [ref("technical", "outlookLabel"), ref("technical", "rsi")], claimIdsFor(by.technical, (c) => /RSI|outlook/i.test(c.text)));
  }

  const opposite = (a, b) => (a === "Bullish" && b === "Bearish") || (a === "Bearish" && b === "Bullish");
  if (mkt.direction20d === "disagree" || opposite(label, mkt.benchmarkOutlookLabel)) {
    push("stock_vs_benchmark_direction", "medium", ["technical", "marketRisk"],
      `The stock and the benchmark point in different directions (stock outlook ${label ?? "n/a"}, benchmark outlook ${mkt.benchmarkOutlookLabel ?? "n/a"}, 20-session direction ${mkt.direction20d ?? "n/a"}).`,
      [ref("marketRisk", "direction20d"), ref("marketRisk", "benchmarkOutlookLabel"), ref("technical", "outlookLabel")],
      claimIdsFor(by.marketRisk, (c) => /opposite|Benchmark indicator/i.test(c.text)));
  }

  if (label === "Bullish" && news.negativeEvents >= 1) {
    push("technical_bullish_vs_negative_events", news.negativeEvents >= 2 ? "high" : "medium", ["technical", "news"],
      `Technical outlook is Bullish while ${news.negativeEvents} recent validated event(s) are negative.`,
      [ref("technical", "outlookLabel"), ref("news", "negativeEvents")], claimIdsFor(by.news, (c) => c.stance === "bearish"));
  }
  if (label === "Bearish" && news.positiveEvents >= 1) {
    push("technical_bearish_vs_positive_events", "low", ["technical", "news"],
      `Technical outlook is Bearish while ${news.positiveEvents} recent validated event(s) are positive.`,
      [ref("technical", "outlookLabel"), ref("news", "positiveEvents")], claimIdsFor(by.news, (c) => c.stance === "bullish"));
  }

  if (label === "Bullish") {
    if (mkt.stockVolatility > t.highVolatility || mkt.volatilityRatio > t.highVolRatio) {
      push("bullish_trend_vs_high_volatility", "medium", ["technical", "marketRisk"],
        `Technical outlook is Bullish but realised volatility is elevated (stock ${mkt.stockVolatility}, ratio to benchmark ${mkt.volatilityRatio}).`,
        [ref("technical", "outlookLabel"), ref("marketRisk", "stockVolatility"), ref("marketRisk", "volatilityRatio")],
        claimIdsFor(by.marketRisk, (c) => /volatility/i.test(c.text)));
    }
    if (opt.callPnlDownPct !== undefined && opt.callPnlDownPct <= -t.largeCallDownsidePct) {
      push("bullish_trend_vs_large_downside_premium_risk", "medium", ["technical", "riskScenario"],
        `Technical outlook is Bullish but a long call loses ${Math.abs(opt.callPnlDownPct)}% of its modelled premium in the ${opt.largestDownMovePct}% scenario.`,
        [ref("technical", "outlookLabel"), ref("riskScenario", "callPnlDownPct")], claimIdsFor(by.riskScenario, (c) => c.stance === "risk"));
    }
  }

  if (label === "Bullish" && fund.fundamentalStrength === "weak") {
    push("fundamentals_weak_vs_technicals_strong", "medium", ["technical", "fundamental"],
      "Technical outlook is Bullish while fundamental rule checks lean weak.",
      [ref("technical", "outlookLabel"), ref("fundamental", "fundamentalStrength")], claimIdsFor(by.fundamental, (c) => c.stance === "bearish"));
  }
  if (label === "Bearish" && fund.fundamentalStrength === "strong") {
    push("fundamentals_strong_vs_technicals_weak", "low", ["technical", "fundamental"],
      "Technical outlook is Bearish while fundamental rule checks lean strong.",
      [ref("technical", "outlookLabel"), ref("fundamental", "fundamentalStrength")], claimIdsFor(by.fundamental, (c) => c.stance === "bullish"));
  }
  return out;
}

module.exports = { detectConflicts, THRESHOLDS };
