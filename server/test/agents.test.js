const test = require("node:test");
const assert = require("node:assert/strict");
const { fx, fakeAnalytics, baseInput, fakeLLM, NEWS } = require("./helpers");
const { runTechnicalAgent } = require("../agents/technicalAgent");
const { runOptionsAgent } = require("../agents/optionsAgent");
const { runRiskScenarioAgent, computeRisk } = require("../agents/riskScenarioAgent");
const { runMarketRiskAgent } = require("../agents/marketRiskAgent");
const { runFundamentalAgent } = require("../agents/fundamentalAgent");
const { runNewsAgent } = require("../agents/newsAgent");
const { compile } = require("../lib/validate");
const contract = compile(require("../schemas/agent.schema.json"));

const services = () => ({ analytics: fakeAnalytics(), llm: fakeLLM([]) });

function assertClaimsResolve(agent) {
  for (const c of agent.claims) {
    assert.ok(c.evidence.length > 0, `claim ${c.id} has evidence`);
    for (const e of c.evidence.filter((x) => x.type === "metric")) {
      const [name, , key] = e.ref.split(".");
      assert.equal(name, agent.agentName);
      assert.ok(key in agent.metrics, `${e.ref} must exist in metrics`);
    }
  }
  assert.equal(agent.findings.length, agent.claims.length, "findings mirror claims");
}

test("technical agent: values come from analytics, claims resolve, contract holds", async () => {
  const s = services();
  const a = await runTechnicalAgent(baseInput, s);
  const f = fx("outlook_reliance");
  assert.equal(a.status, "completed");
  assert.equal(a.metrics.rsi, f.indicators.rsi);
  assert.equal(a.metrics.outlookLabel, f.outlook.label);
  assert.ok(contract(a).ok, JSON.stringify(contract(a).errors));
  assertClaimsResolve(a);
  assert.ok(a.findings.some((x) => /Bollinger/.test(x)) && a.findings.some((x) => /support/.test(x)));
});

test("technical agent: no ticker or analytics failure -> contract-conformant failure", async () => {
  const bad = await runTechnicalAgent({}, services());
  assert.equal(bad.status, "failed");
  const down = await runTechnicalAgent(baseInput, { analytics: fakeAnalytics({ outlook: async () => { throw new Error("boom"); } }) });
  assert.equal(down.status, "failed");
  assert.deepEqual(down.warnings, ["boom"]);
  for (const x of [bad, down]) assert.ok(contract(x).ok);
});

test("options agent: greeks in metrics and no self-call to express", async () => {
  const s = services();
  const a = await runOptionsAgent(baseInput, s);
  assert.equal(a.status, "completed");
  for (const k of ["callDelta", "putDelta", "gamma", "vegaPerVolPoint", "callThetaPerDay", "callRho"]) assert.ok(k in a.metrics, k);
  assert.equal(a.scenarios.length, 5);
  assert.ok(contract(a).ok);
  assertClaimsResolve(a);
  assert.deepEqual(s.analytics.calls.map((c) => c.name), ["options"]);
});

test("riskScenario: P&L = revalued premium - entry premium, times quantity", async () => {
  const opt = await runOptionsAgent(baseInput, services());
  const k = computeRisk(opt, 2);
  const row = opt.scenarios.find((x) => x.stock_change_percent === -10);
  const got = k.rows.find((r) => r.changePct === -10);
  assert.ok(Math.abs(got.callPnl - (row.call.price - opt.call.price) * 2) < 1e-3);
  assert.ok(Math.abs(got.putPnl - (row.put.price - opt.put.price) * 2) < 1e-3);
  assert.ok(Math.abs(k.breakevens.call - (opt.inputs.strike + opt.call.price)) < 1e-3);
  assert.ok(Math.abs(k.breakevens.put - (opt.inputs.strike - opt.put.price)) < 1e-3);
  const a = await runRiskScenarioAgent({ options: opt, quantity: 2 });
  assert.equal(a.status, "completed");
  assert.ok(contract(a).ok);
  assertClaimsResolve(a);
  assert.ok(a.metrics.worstCallPnl >= -opt.call.price * 2 - 1e-6, "long call loss capped at premium");
});

test("riskScenario: failed or missing options -> failed result", async () => {
  assert.equal((await runRiskScenarioAgent({ options: { status: "failed", scenarios: [] } })).status, "failed");
  assert.equal((await runRiskScenarioAgent({})).status, "failed");
});

test("marketRisk agent: beta/correlation/relative performance", async () => {
  const a = await runMarketRiskAgent(baseInput, services());
  const f = fx("marketrisk_reliance");
  assert.equal(a.status, "completed");
  assert.equal(a.metrics.beta, f.metrics.beta);
  assert.equal(a.metrics.benchmark, "^NSEI");
  assert.ok(contract(a).ok);
  assertClaimsResolve(a);
});

test("fundamental agent: rule outputs, no LLM, asOf -> skipped", async () => {
  const a = await runFundamentalAgent(baseInput, services());
  assert.equal(a.status, "completed");
  assert.ok(a.metrics.roe > 0.14 && a.assessment.profitability);
  assert.ok(contract(a).ok);
  assertClaimsResolve(a);
  const sk = await runFundamentalAgent({ ...baseInput, asOf: "2024-01-01" }, services());
  assert.equal(sk.status, "skipped");
  assert.ok(contract(sk).ok);
});

test("fundamental agent: unavailable metrics are not imputed", async () => {
  const fund = fx("fundamentals_x");
  for (const k of ["roe", "roce", "debtToEquity"]) fund.metrics[k] = { value: null, available: false, source: null, asOf: null };
  const a = await runFundamentalAgent(baseInput, { analytics: fakeAnalytics({ fundamentals: async () => fund }) });
  assert.ok(!("roe" in a.metrics) && !("debtToEquity" in a.metrics));
  assert.ok(!a.findings.some((f) => /ROE|Debt-to-equity/.test(f)));
});

const eventsFor = (evs) => fakeLLM([{ events: evs }]);

test("news agent: only verbatim-excerpt events become findings; unsupported excluded", async () => {
  const llm = eventsFor([
    { article_id: "RELIANCE.NS:a1", event_type: "earnings", sentiment: "positive", excerpt: "Reliance Q2 profit rises 12% on retail strength" },
    { article_id: "RELIANCE.NS:a2", event_type: "regulatory", sentiment: "negative", excerpt: "regulator launches formal investigation" },   // not verbatim
    { article_id: "RELIANCE.NS:zzz", event_type: "other", sentiment: "neutral", excerpt: "x" },                                       // unknown article
  ]);
  const a = await runNewsAgent(baseInput, { analytics: fakeAnalytics(), llm });
  assert.equal(a.status, "completed");
  assert.equal(a.findings.length, 1);
  assert.equal(a.metrics.eventsValidated, 1);
  assert.equal(a.metrics.eventsUnsupported, 2);
  assert.deepEqual(a.claims[0].evidence, [{ type: "article", ref: "RELIANCE.NS:a1" }]);
  assert.ok(a.events.filter((e) => e.reviewStatus === "unsupported").length === 2);
  assert.ok(contract(a).ok);
});

test("news agent: excerpt whitespace differences tolerated but content must match", async () => {
  const llm = eventsFor([{ article_id: "RELIANCE.NS:a2", event_type: "regulatory", sentiment: "negative", excerpt: "SEBI has   sought details." }]);
  const a = await runNewsAgent(baseInput, { analytics: fakeAnalytics(), llm });
  assert.equal(a.metrics.eventsValidated, 1);
});

test("news agent: no LLM -> partial, no findings; no articles -> completed with warning", async () => {
  const noLlm = await runNewsAgent(baseInput, { analytics: fakeAnalytics(), llm: fakeLLM([], { available: false }) });
  assert.equal(noLlm.status, "partial");
  assert.equal(noLlm.findings.length, 0);
  const none = await runNewsAgent(baseInput, { analytics: fakeAnalytics({ news: async () => ({ articles: [], count: 0 }) }), llm: fakeLLM([]) });
  assert.equal(none.status, "completed");
  assert.ok(none.warnings.some((w) => /No dated articles/.test(w)));
  assert.ok(contract(noLlm).ok && contract(none).ok);
});

test("news agent: LLM exception with articles retrieved -> partial with a safe message", async () => {
  const a = await runNewsAgent(baseInput, { analytics: fakeAnalytics(), llm: fakeLLM([new Error("boom secret detail")]) });
  assert.equal(a.status, "partial");
  assert.ok(a.articles.length > 0);
  assert.ok(a.warnings.includes("AI service unavailable; rule-based summary shown."));
  assert.ok(!JSON.stringify(a.warnings).includes("secret"));
});

test("news agent: analytics errors and raw fetcher warnings are replaced by a short message (raw kept in _debug)", async () => {
  const boom = await runNewsAgent(baseInput, { analytics: fakeAnalytics({ news: async () => { throw new Error("Analytics returned HTTP 502: Embedding function quantlens_hash not found"); } }), llm: fakeLLM([], { available: false }) });
  assert.equal(boom.status, "failed");
  assert.deepEqual(boom.warnings, ["News data temporarily unavailable."]);
  assert.match(JSON.stringify(boom._debug), /quantlens_hash/);
  const warn = await runNewsAgent(baseInput, { analytics: fakeAnalytics({ news: async () => ({ ...JSON.parse(JSON.stringify(require("./helpers").NEWS)), refresh: { warnings: ["google_news_rss failed: ConnectTimeout: https://news.google.com/rss"] } }) }), llm: fakeLLM([], { available: false }) });
  assert.equal(warn.status, "partial");
  assert.ok(warn.articles.length > 0);
  assert.ok(warn.warnings.includes("News data temporarily unavailable."));
  assert.ok(!JSON.stringify(warn.warnings).includes("google_news_rss"));
  assert.match(JSON.stringify(warn._debug), /google_news_rss/);
});
