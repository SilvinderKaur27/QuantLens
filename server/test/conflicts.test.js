const test = require("node:test");
const assert = require("node:assert/strict");
const { detectConflicts } = require("../orchestrator/conflicts");

const agent = (agentName, metrics, extra = {}) => ({ agentName, status: "completed", metrics, claims: [], findings: [], warnings: [], ...extra });
const ids = (cs) => cs.map((c) => c.id);

test("bullish trend vs overbought RSI", () => {
  const c = detectConflicts([agent("technical", { outlookLabel: "Bullish", rsi: 78 })]);
  assert.deepEqual(ids(c), ["trend_bullish_vs_rsi_overbought"]);
  assert.equal(c[0].severity, "medium");
  assert.deepEqual(c[0].agents, ["technical"]);
  assert.ok(c[0].evidence.length >= 2);
});

test("bearish trend vs oversold RSI", () => {
  assert.deepEqual(ids(detectConflicts([agent("technical", { outlookLabel: "Bearish", rsi: 22 })])), ["trend_bearish_vs_rsi_oversold"]);
});

test("stock vs NIFTY direction: 20-session disagreement or opposite outlooks", () => {
  const a = detectConflicts([agent("technical", { outlookLabel: "Neutral" }), agent("marketRisk", { direction20d: "disagree" })]);
  assert.ok(ids(a).includes("stock_vs_benchmark_direction"));
  const b = detectConflicts([agent("technical", { outlookLabel: "Bullish", rsi: 50 }), agent("marketRisk", { direction20d: "agree", benchmarkOutlookLabel: "Bearish" })]);
  assert.ok(ids(b).includes("stock_vs_benchmark_direction"));
  const none = detectConflicts([agent("technical", { outlookLabel: "Bullish", rsi: 50 }), agent("marketRisk", { direction20d: "agree", benchmarkOutlookLabel: "Bullish" })]);
  assert.equal(none.length, 0);
});

test("technical bullish vs negative events; severity rises with count", () => {
  const one = detectConflicts([agent("technical", { outlookLabel: "Bullish", rsi: 50 }), agent("news", { negativeEvents: 1 })]);
  const two = detectConflicts([agent("technical", { outlookLabel: "Bullish", rsi: 50 }), agent("news", { negativeEvents: 2 })]);
  assert.equal(one[0].severity, "medium");
  assert.equal(two[0].severity, "high");
  assert.equal(two[0].id, "technical_bullish_vs_negative_events");
});

test("bullish trend vs high volatility and vs large call downside", () => {
  const c = detectConflicts([
    agent("technical", { outlookLabel: "Bullish", rsi: 50 }),
    agent("marketRisk", { stockVolatility: 0.5, volatilityRatio: 2, direction20d: "agree" }),
    agent("riskScenario", { callPnlDownPct: -80, largestDownMovePct: -10 }),
  ]);
  assert.ok(ids(c).includes("bullish_trend_vs_high_volatility"));
  assert.ok(ids(c).includes("bullish_trend_vs_large_downside_premium_risk"));
});

test("fundamentals weak vs technicals strong, and strong vs weak", () => {
  assert.ok(ids(detectConflicts([agent("technical", { outlookLabel: "Bullish", rsi: 50 }), agent("fundamental", { fundamentalStrength: "weak" })])).includes("fundamentals_weak_vs_technicals_strong"));
  assert.ok(ids(detectConflicts([agent("technical", { outlookLabel: "Bearish", rsi: 50 }), agent("fundamental", { fundamentalStrength: "strong" })])).includes("fundamentals_strong_vs_technicals_weak"));
});

test("failed or skipped agents never trigger rules; no data -> no conflicts", () => {
  const c = detectConflicts([{ ...agent("technical", { outlookLabel: "Bullish", rsi: 99 }), status: "failed" }]);
  assert.deepEqual(c, []);
  assert.deepEqual(detectConflicts([]), []);
});

test("conflicts are reported, not averaged: all fired rules are returned", () => {
  const c = detectConflicts([
    agent("technical", { outlookLabel: "Bullish", rsi: 80 }), agent("news", { negativeEvents: 3 }),
    agent("fundamental", { fundamentalStrength: "weak" }),
  ]);
  assert.equal(c.length, 3);
});
