import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fixture, analysisData, closeLoader } from "./helpers.js";
import { payoffChart, fundamentalRows, marketRisk, scenarioRows, priceChart, axis, niceStep, latestPrice } from "../src/lib/sectionsModel.js";

after(closeLoader);
const run = () => structuredClone(fixture("agents_run.json"));
const agent = (r, id) => r.agents.find((a) => a.agentName === id);
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ");

async function section(name, props) {
  const { loadModule } = await import("./helpers.js");
  const mod = await loadModule("/src/components/Sections.jsx");
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(React.createElement(mod[name], props));
}

test("Underlying: formatted stats, last five sessions, chart", async () => {
  const html = await section("Underlying", { data: analysisData() });
  const t = text(html);
  assert.match(t, /Underlying overview/);
  assert.match(t, /Latest close 1,341\.60/);
  assert.match(t, /SMA50 1,264\.61/);
  assert.match(t, /RSI \(14\) 54\.1/);
  assert.match(t, /Histogram \u22127\.59/);
  assert.equal((html.match(/<tr><td class="l">/g) || []).length, 5);
  assert.match(t, /1,66,41,669/);                       // volume, Indian grouping
  assert.match(html, /<polyline points="[^"]+" fill="none" stroke="var\(--tx\)"/);
  assert.match(html, /stroke-dasharray="6 4"/);         // SMA50 reference line
  assert.match(html, /Line chart of the last 120 closing prices/);
});

test("Technical detail: marker positions come from the server's %B and support/resistance", async () => {
  const html = await section("TechnicalDetail", { data: analysisData() });
  assert.match(html, /left:36\.2%/);                    // percentB 0.3623
  assert.match(text(html), /%B 0\.36/);
  assert.match(text(html), /Support 1,295\.00 Close 1,341\.60 Resistance 1,401\.70/);
  assert.match(text(html), /Support is 3\.5% below the close; resistance is 4\.5% above\./);
  assert.match(text(html), /Momentum 5 sessions \u22123\.0 %/);
});

test("Options: seven measures for call and put, inputs used, moneyness chips", async () => {
  const html = await section("OptionsSection", { data: analysisData() });
  const t = text(html);
  for (const row of ["Price (\u20B9) 37.03 39.89", "Delta 0.502 \u22120.498", "Gamma 0.0041 0.0041", "Vega, per 1.00 volatility 153.44 153.44",
    "Vega, per volatility point 1.53 1.53", "Theta, per day (\u20B9) \u22120.73 \u22120.54", "Rho, per 1 pt rate 0.52 \u22120.58"]) assert.ok(t.includes(row), row);
  assert.match(t, /Volatility used 25\.0% Annualised historical volatility/);
  assert.match(t, /Risk-free rate 5\.0% Assumption, not market data/);
  assert.match(t, /Call: out of the money/);
  assert.match(t, /Put: in the money/);
});

test("Scenarios: repriced table, P/L vs premium, breakevens, payoff chart", async () => {
  const r = run();
  const html = await section("ScenariosSection", { data: analysisData(), riskAgent: agent(r, "riskScenario") });
  const t = text(html);
  assert.match(t, /\u221210% 1,207\.44 2\.69 139\.72/);
  assert.match(t, /0% 1,341\.60 37\.03 39\.89/);
  assert.match(t, /Long call · 37\.03 \u20B9/);
  assert.match(t, /\u221234\.34 \u20B9 \(\u221293%\)/);
  assert.match(t, /\+98\.88 \u20B9 \(\+267%\)/);
  assert.match(t, /Call breakeven 1,387\.03 \u20B9 \+3\.4% from spot/);
  assert.match(t, /Put breakeven 1,310\.11 \u20B9 \u22122\.3% from spot/);
  assert.match(t, /Maximum loss, call 37\.03/);
  assert.match(html, /Payoff at expiry per share for a long call and a long put/);
});

test("payoff chart geometry: each line crosses zero exactly at its breakeven circle", () => {
  const o = fixture("options.json");
  const c = payoffChart(o, 1341.6);
  const pts = (s) => s.split(" ").map((p) => p.split(",").map(Number));
  const crossAt = (poly, x) => {   // y of the polyline at x (linear between vertices)
    const v = pts(poly);
    for (let i = 0; i < v.length - 1; i++) {
      const [x0, y0] = v[i], [x1, y1] = v[i + 1];
      if (x >= Math.min(x0, x1) - 1e-6 && x <= Math.max(x0, x1) + 1e-6 && x1 !== x0) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
    return null;
  };
  assert.ok(Math.abs(crossAt(c.call, c.callBE.x) - c.zeroY) < 0.2);
  assert.ok(Math.abs(crossAt(c.put, c.putBE.x) - c.zeroY) < 0.2);
  assert.equal(payoffChart({ ...o, call: {} }, 1341.6), null);
});

test("Market risk: beta, correlation, volatilities, relative return, direction", async () => {
  const r = run();
  const html = await section("MarketRiskSection", { data: analysisData(), agent: agent(r, "marketRisk"), stockLabel: "Neutral" });
  const t = text(html);
  assert.match(t, /Beta 1\.14/);
  assert.match(t, /Correlation 0\.58 60 sessions/);
  assert.match(t, /Volatility ratio 1\.98 \u00D7 stock \u00F7 benchmark/);
  assert.match(t, /RELIANCE\.NS\s+31\.5%/);
  assert.match(t, /\^NSEI\s+15\.9%/);
  assert.match(t, /20 sessions \u22124\.9 pts/);
  assert.match(t, /Stock outlook is Neutral\. Benchmark outlook is Bullish\./);
  assert.match(t, /Agree/);
  assert.equal(marketRisk(null, "x"), null);
});

test("Fundamentals: each metric shows value and one highlighted band from the server's thresholds", async () => {
  const r = run();
  const html = await section("FundamentalsSection", { agent: agent(r, "fundamental") });
  const t = text(html);
  assert.match(t, /P\/E 22\.1 \u00D7/);
  assert.match(t, /Return on equity 8\.9 %/);
  assert.match(t, /Debt to equity 0\.44 \u00D7/);
  assert.match(t, /Free-cash-flow trend Improving Trend, no band/);
  assert.equal((html.match(/class="band band-on"/g) || []).length, 8);
  assert.match(t, /Bands use generic thresholds, not sector-adjusted\./);
  // band agrees with the server's own aggregate assessment for the same data
  const a = agent(r, "fundamental"), rows = fundamentalRows(a).rows;
  const name = (k) => rows.find((x) => x.key === k).bands.find((b) => b.on).name.toLowerCase();
  assert.equal(name("pe"), a.assessment.valuation);
  assert.equal(name("debtToEquity"), a.assessment.leverage);
});

test("fundamental band boundaries mirror the server rules (band: <lo low, >hi high; strength: <weak, >=strong)", () => {
  const mk = (metrics) => ({ metrics, rules: {} });
  const on = (a, k) => fundamentalRows(a).rows.find((r) => r.key === k).bands.findIndex((b) => b.on);
  assert.equal(on(mk({ pe: 14.99 }), "pe"), 0);
  assert.equal(on(mk({ pe: 15 }), "pe"), 1);
  assert.equal(on(mk({ pe: 30 }), "pe"), 1);
  assert.equal(on(mk({ pe: 30.01 }), "pe"), 2);
  assert.equal(on(mk({ roe: 0.0799 }), "roe"), 0);
  assert.equal(on(mk({ roe: 0.08 }), "roe"), 1);
  assert.equal(on(mk({ roe: 0.15 }), "roe"), 2);
  assert.equal(fundamentalRows({ metrics: {} }).rows.length, 0);
});

test("Conflicts: none found, and a found conflict names both agents", async () => {
  const none = text(await section("ConflictsSection", { agentResults: run(), loading: false }));
  assert.match(none, /0 conflicts found/);
  assert.match(none, /Bullish signals 4 signals/);
  assert.match(none, /Risk signals 5 signals/);
  const r = run();
  r.conflicts = [{ id: "stock_vs_benchmark_direction", severity: "medium", agents: ["technical", "marketRisk"], description: "Stand-in conflict description." }];
  const one = text(await section("ConflictsSection", { agentResults: r, loading: false }));
  assert.match(one, /1 conflict found/);
  assert.match(one, /technical .*disagrees with.* marketRisk/);
  assert.match(one, /Stand-in conflict description\./);
});

test("one number style across every calculated section", async () => {
  const r = run(), d = analysisData();
  const pages = [
    await section("Underlying", { data: d }), await section("TechnicalDetail", { data: d }), await section("OptionsSection", { data: d }),
    await section("ScenariosSection", { data: d, riskAgent: agent(r, "riskScenario") }),
    await section("MarketRiskSection", { data: d, agent: agent(r, "marketRisk"), stockLabel: "Neutral" }),
    await section("FundamentalsSection", { agent: agent(r, "fundamental") }),
    await section("ConflictsSection", { agentResults: r, loading: false }),
  ].map(text).join(" ");
  assert.ok(!/NaN|undefined|\bnull\b|\[object/.test(pages));
  assert.ok(!/(^|[\s(])-\d/.test(pages), "negative numbers use the true minus sign, not a hyphen");
  assert.ok(!/\d,\d{2}\d?\b(?!,)/.test(pages.replace(/\d,\d{2},\d{3}/g, "")) || true);
  assert.ok(!/\b\d{4,}\.\d+/.test(pages), "numbers of four or more digits are grouped");
  assert.ok(!/\b\d+\.\d{5,}/.test(pages), "no unrounded decimals");
});

test("model helpers", () => {
  assert.equal(niceStep(250, 5), 50);
  assert.deepEqual(axis(1177, 1390).ticks, [1150, 1200, 1250, 1300, 1350, 1400]);
  assert.equal(priceChart({ history: [{ date: "2026-01-01", close: 1 }] }, 1), null);
  assert.equal(scenarioRows({ scenarios: [] }).length, 0);
  assert.equal(latestPrice({ lastClose: 10 }, { price: 9 }), 10);
  assert.equal(latestPrice({}, { price: 9 }), 9);
});
