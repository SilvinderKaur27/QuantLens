const test = require("node:test");
const assert = require("node:assert/strict");
const { fakeAnalytics, fakeLLM, baseInput } = require("./helpers");
const { runAgents, runAnalysis, AGENT_ORDER } = require("../orchestrator/runAnalysis");
const { buildReport } = require("../orchestrator/report");
const { compile } = require("../lib/validate");
const contract = compile(require("../schemas/agent.schema.json"));

const eventsLLM = () => fakeLLM([
  (req) => req.name === "event_extraction"
    ? { events: [{ article_id: "RELIANCE.NS:a2", event_type: "regulatory", sentiment: "negative", excerpt: "SEBI has sought details." }] }
    : { overall: { text: "Mixed picture.", claimIds: ["technical.c1"] }, supporting: [], opposing: [], conflicts: [], limitations: [] },
]);

test("all six agents run and satisfy the contract (T8)", async () => {
  const agents = await runAgents(baseInput, { analytics: fakeAnalytics(), llm: eventsLLM() });
  assert.deepEqual(agents.map((a) => a.agentName), AGENT_ORDER);
  for (const a of agents) assert.ok(contract(a).ok, `${a.agentName}: ${JSON.stringify(contract(a).errors)}`);
  assert.ok(agents.every((a) => a.status === "completed"), agents.map((a) => `${a.agentName}:${a.status}`).join());
});

test("T7: a forced agent failure (throw) preserves all other agents", async () => {
  const agents = await runAgents(baseInput, { analytics: fakeAnalytics(), llm: eventsLLM() }, {
    runners: { marketRisk: async () => { throw new Error("forced failure"); } } });
  const by = Object.fromEntries(agents.map((a) => [a.agentName, a]));
  assert.equal(by.marketRisk.status, "failed");
  assert.match(by.marketRisk.warnings[0], /forced failure/);
  for (const n of ["technical", "options", "riskScenario", "fundamental", "news"]) assert.equal(by[n].status, "completed", n);
  for (const a of agents) assert.ok(contract(a).ok);
});

test("T7: agent timeout is isolated", async () => {
  const agents = await runAgents(baseInput, { analytics: fakeAnalytics(), llm: eventsLLM() }, {
    agentTimeoutMs: 50, runners: { fundamental: () => new Promise(() => {}) } });
  const f = agents.find((a) => a.agentName === "fundamental");
  assert.equal(f.status, "failed");
  assert.match(f.warnings[0], /timed out/);
  assert.equal(agents.find((a) => a.agentName === "technical").status, "completed");
});

test("options failure cascades only to riskScenario", async () => {
  const analytics = fakeAnalytics({ options: async () => { throw new Error("bs down"); } });
  const agents = await runAgents(baseInput, { analytics, llm: eventsLLM() });
  const st = Object.fromEntries(agents.map((a) => [a.agentName, a.status]));
  assert.equal(st.options, "failed");
  assert.equal(st.riskScenario, "failed");
  assert.equal(st.technical, "completed");
  assert.equal(st.marketRisk, "completed");
});

test("include flags switch agents off (used by ablations)", async () => {
  const agents = await runAgents(baseInput, { analytics: fakeAnalytics(), llm: eventsLLM() }, { include: { news: false, fundamental: false } });
  assert.ok(!agents.some((a) => ["news", "fundamental"].includes(a.agentName)));
});

test("runAnalysis (legacy shape): six agents + synthesis entry + overallStatus", async () => {
  const r = await runAnalysis(baseInput, { analytics: fakeAnalytics(), llm: eventsLLM() });
  assert.equal(r.overallStatus, "complete");
  assert.equal(r.agents.length, 7);
  assert.equal(r.agents.at(-1).agentName, "synthesis");
  assert.ok(Array.isArray(r.conflicts));
});

test("buildReport: all sections, six agents, uncertainty with conflict count, evidence resolved", async () => {
  const r = await buildReport(baseInput, { analytics: fakeAnalytics(), llm: eventsLLM() });
  for (const k of ["inputs", "assumptions", "quant", "outlook", "agents", "conflicts", "synthesis", "uncertainty", "evidence", "meta"]) assert.ok(k in r, k);
  assert.equal(r.agents.length, 6);
  assert.equal(r.uncertainty.conflictCount, r.conflicts.length);
  for (const k of ["dataCompleteness", "dataRecencyDays", "indicatorAgreement"]) assert.ok(k in r.uncertainty);
  assert.ok(["llm", "fallback"].includes(r.meta.mode));
  assert.ok(r.meta.promptVersion.synthesis && r.meta.latencyMs >= 0);
  const metricEv = r.evidence.flatMap((e) => e.evidence).find((e) => e.type === "metric");
  assert.ok(metricEv.value !== null && metricEv.value !== undefined);
  assert.match(r.assumptions.timeConvention, /365/);
});

test("acceptance: report survives a forced agent failure and still has synthesis + uncertainty", async () => {
  const analytics = fakeAnalytics({ fundamentals: async () => { throw new Error("yfinance rate limit"); } });
  const r = await buildReport(baseInput, { analytics, llm: eventsLLM() });
  assert.equal(r.agents.length, 6);
  assert.equal(r.overallStatus, "partial");
  assert.equal(r.agents.find((a) => a.agentName === "fundamental").status, "failed");
  assert.ok(r.synthesis && r.synthesis.mode);
  assert.deepEqual(r.uncertainty.agentCoverage.notCompleted, [{ agent: "fundamental", status: "failed" }]);
});

test("report without an LLM key -> synthesis fallback, report still complete", async () => {
  const r = await buildReport(baseInput, { analytics: fakeAnalytics(), llm: fakeLLM([], { available: false }) });
  assert.equal(r.synthesis.mode, "fallback");
  assert.equal(r.agents.find((a) => a.agentName === "news").status, "partial");
});

test("conflict checker feeds the report and the synthesis keeps the disagreement", async () => {
  const analytics = fakeAnalytics({ outlook: async () => {
    const f = JSON.parse(JSON.stringify(require("./helpers").fx("outlook_reliance")));
    f.outlook.label = "Bullish"; f.indicators.rsi = 82; return f; } });
  const r = await buildReport(baseInput, { analytics, llm: fakeLLM([], { available: false }) });
  assert.ok(r.conflicts.some((c) => c.id === "trend_bullish_vs_rsi_overbought"));
  assert.ok(r.synthesis.conflicts.some((c) => c.conflictId === "trend_bullish_vs_rsi_overbought"));
});
