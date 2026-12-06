const { ClaimBuilder, metricRef, result, failed, cleanMetrics, num } = require("../lib/agentResult");

const NAME = "technical";

async function runTechnicalAgent(input = {}, services = {}) {
  const ticker = typeof input.ticker === "string" ? input.ticker.trim().toUpperCase() : "";
  if (!ticker) return failed(NAME, "A valid ticker symbol is required.");
  try {
    const data = await services.analytics.outlook(ticker, { asOf: input.asOf });
    const t = data.indicators || {};
    const o = data.outlook || {};
    const b = t.bollinger || {};
    const v = t.volume || {};
    const sr = t.supportResistance || {};
    const m = t.momentum || {};

    const metrics = cleanMetrics({
      currentPrice: num(t.price), sma50: num(t.sma50), rsi: num(t.rsi), macd: num(t.macd),
      macdSignal: num(t.macdSignal), macdHistogram: num(t.macdHistogram),
      bollingerUpper: num(b.upper), bollingerLower: num(b.lower), bollingerPercentB: num(b.percentB),
      volumeRatio: num(v.ratio), support: num(sr.support), resistance: num(sr.resistance),
      distanceToSupportPct: num(sr.distanceToSupportPct), distanceToResistancePct: num(sr.distanceToResistancePct),
      roc5: num(m.roc5), roc10: num(m.roc10),
      outlookLabel: o.label, outlookScore: o.score ?? undefined,
      signalsAvailable: num(o.signalsAvailable), lastBarDate: t.lastBarDate,
    });

    const c = new ClaimBuilder(NAME);
    const R = (k) => metricRef(NAME, k);
    if (t.priceVsSma50 === "above") c.add(`Price (${t.price}) is above the 50-period simple moving average (${t.sma50}).`, [R("currentPrice"), R("sma50")], "bullish");
    else if (t.priceVsSma50 === "below") c.add(`Price (${t.price}) is below the 50-period simple moving average (${t.sma50}).`, [R("currentPrice"), R("sma50")], "bearish");
    else if (t.priceVsSma50) c.add("Price is equal to the 50-period simple moving average.", [R("currentPrice"), R("sma50")], "neutral");

    if (metrics.rsi !== undefined) {
      if (metrics.rsi > 70) c.add(`RSI is ${metrics.rsi}, above 70, indicating potentially overbought conditions.`, [R("rsi")], "risk");
      else if (metrics.rsi < 30) c.add(`RSI is ${metrics.rsi}, below 30, indicating potentially oversold conditions.`, [R("rsi")], "risk");
      else c.add(`RSI is ${metrics.rsi}, between 30 and 70.`, [R("rsi")], "neutral");
    }
    if (metrics.macdHistogram !== undefined) {
      if (metrics.macdHistogram > 0) c.add(`MACD histogram is ${metrics.macdHistogram} (MACD above its signal line), suggesting positive momentum.`, [R("macd"), R("macdSignal"), R("macdHistogram")], "bullish");
      else if (metrics.macdHistogram < 0) c.add(`MACD histogram is ${metrics.macdHistogram} (MACD below its signal line), suggesting negative momentum.`, [R("macd"), R("macdSignal"), R("macdHistogram")], "bearish");
      else c.add("MACD is equal to its signal line.", [R("macdHistogram")], "neutral");
    }
    if (b.position === "above upper band") c.add(`Price is above the upper Bollinger Band (${b.upper}), a stretched condition.`, [R("bollingerUpper"), R("currentPrice")], "risk");
    else if (b.position === "below lower band") c.add(`Price is below the lower Bollinger Band (${b.lower}), a stretched condition.`, [R("bollingerLower"), R("currentPrice")], "risk");
    else if (b.position) c.add(`Price is inside the Bollinger Bands (%B ${b.percentB}).`, [R("bollingerPercentB")], "neutral");
    if (v.trend) c.add(`Latest volume is ${v.trend} (${v.ratio}x the 20-session average).`, [R("volumeRatio")], "neutral");
    if (sr.support !== undefined) c.add(`20-session support is ${sr.support} (${sr.distanceToSupportPct}% below price) and resistance is ${sr.resistance} (${sr.distanceToResistancePct}% above).`, [R("support"), R("resistance")], "neutral");
    if (metrics.roc5 !== undefined && metrics.roc10 !== undefined) {
      const s = metrics.roc10 > 0 ? "bullish" : metrics.roc10 < 0 ? "bearish" : "neutral";
      c.add(`Momentum: ${(metrics.roc5 * 100).toFixed(2)}% over 5 sessions and ${(metrics.roc10 * 100).toFixed(2)}% over 10 sessions.`, [R("roc5"), R("roc10")], s);
    }
    if (o.label) {
      const text = o.score === null || o.score === undefined
        ? `Indicator outlook: ${o.label} (no score: only ${o.signalsAvailable} of ${o.signalsExpected} indicators available).`
        : `Indicator outlook: ${o.label}, alignment score ${o.score}/100 (a heuristic, not a probability).`;
      c.add(text, [R("outlookLabel"), ...(o.score != null ? [R("outlookScore")] : [])],
        o.label === "Bullish" ? "bullish" : o.label === "Bearish" ? "bearish" : "neutral");
    }

    const warnings = [];
    if (data.stale) warnings.push("Price data is stale (served from cache after a fetch failure).");
    if (c.findings.length === 0) warnings.push("No usable technical indicators were returned.");
    return result(NAME, {
      status: c.findings.length ? "completed" : "failed", ticker, findings: c.findings, claims: c.claims,
      metrics, warnings, outlook: o, uncertainty: data.uncertainty, indicators: t,
      stale: !!data.stale, source: "analytics /outlook",
    });
  } catch (error) {
    return failed(NAME, error, { ticker });
  }
}

module.exports = { runTechnicalAgent };
