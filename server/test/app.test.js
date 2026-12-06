const test = require("node:test");
const assert = require("node:assert/strict");
const { fakeAnalytics, fakeLLM, tmpDir, baseInput } = require("./helpers");
const { createApp } = require("../app");
const { createReportStore } = require("../lib/reportStore");

async function withServer(overrides, fn) {
  const store = createReportStore({ dir: tmpDir() });
  const app = createApp({ store, ...overrides });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const http = async (path, body, method) => {
    const res = await fetch(base + path, body === undefined ? undefined
      : { method: method || "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try { await fn(http, base); } finally { server.close(); }
}
const llmOff = () => fakeLLM([], { available: false });

test("server module loads and app builds without GEMINI_API_KEY", async () => {
  const saved = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const { createLLM } = require("../lib/llm");
    const llm = createLLM();
    assert.equal(llm.available(), false);
    await assert.rejects(llm.generateJson({ system: "s", user: "u", schema: { type: "object" } }), /GEMINI_API_KEY/);
    await withServer({ analytics: fakeAnalytics(), llm }, async (http) => {
      const r = await http(`/api/health`);
      assert.equal(r.status, 200);
      assert.equal(r.body.llm.configured, false);
    });
  } finally { if (saved !== undefined) process.env.GEMINI_API_KEY = saved; }
});

test("GET /api/health aggregates express + analytics; degraded when Flask is down", async () => {
  await withServer({ analytics: fakeAnalytics(), llm: llmOff() }, async (http) => {
    const r = await http("/api/health");
    assert.equal(r.body.status, "ok"); assert.equal(r.body.analytics.ok, true); assert.equal(r.body.ok, true);
  });
  const down = fakeAnalytics({ health: async () => { throw new Error("refused"); } });
  await withServer({ analytics: down, llm: llmOff() }, async (http) => {
    const r = await http("/api/health");
    assert.equal(r.status, 200); assert.equal(r.body.status, "degraded"); assert.equal(r.body.analytics.ok, false);
  });
});

test("POST /api/report returns the full structured report and persists it", async () => {
  await withServer({ analytics: fakeAnalytics(), llm: llmOff() }, async (http) => {
    const r = await http("/api/report", baseInput);
    assert.equal(r.status, 200);
    for (const k of ["inputs", "assumptions", "quant", "outlook", "agents", "conflicts", "synthesis", "uncertainty", "evidence", "meta"]) assert.ok(k in r.body, k);
    assert.equal(r.body.agents.length, 6);
    const stored = await http(`/api/reports/${r.body.reportId}`);
    assert.equal(stored.body.reportId, r.body.reportId);
    const ev = await http(`/api/evidence/${r.body.reportId}`);
    assert.ok(ev.body.evidence.length > 0);
    const list = await http("/api/reports");
    assert.equal(list.body.reports[0].reportId, r.body.reportId);
    assert.equal((await http("/api/reports/../../etc")).status, 404);
  });
});

test("/api/explain ignores client-supplied numbers and computes server-side", async () => {
  const analytics = fakeAnalytics();
  const llm = fakeLLM([{ overall: { text: "Mixed.", claimIds: ["technical.c1"] }, supporting: [], opposing: [], conflicts: [], limitations: [] }]);
  await withServer({ analytics, llm }, async (http) => {
    const r = await http("/api/explain", { ...baseInput,
      trend: { rsi: 99.99, price: 1 }, options: { call: { price: 7777 } }, confidenceOutlook: { stock: { label: "Bullish", score: 100 } },
      analysis: { agents: [{ agentName: "evil", findings: ["RSI 99.99"] }] } });
    assert.equal(r.status, 200);
    assert.ok(r.body.explanation.summary);
    const sent = JSON.stringify(llm.requests.map((q) => q.user));
    assert.ok(!/99\.99|7777|evil/.test(sent), "client numbers must never reach the LLM");
    assert.ok(analytics.calls.every((c) => !JSON.stringify(c.args).includes("99.99")));
  });
});

test("/api/explain, /api/report, /api/agents/run validate inputs", async () => {
  await withServer({ analytics: fakeAnalytics(), llm: llmOff() }, async (http) => {
    for (const path of ["/api/explain", "/api/report", "/api/agents/run", "/api/analyze"]) {
      assert.equal((await http(path, { ticker: "", strike: 1, days: 1, rate: 0.05 })).status, 400);
      assert.equal((await http(path, { ticker: "A.NS", strike: "x", days: 1, rate: 0.05 })).status, 400);
      assert.equal((await http(path, { ticker: "A.NS", strike: 1, days: -1, rate: 0.05 })).status, 400);
      assert.equal((await http(path, { ticker: "bad ticker!", strike: 1, days: 1, rate: 0.05 })).status, 400);
    }
  });
});

test("/api/agents/run keeps the legacy shape (agents incl. synthesis, overallStatus)", async () => {
  await withServer({ analytics: fakeAnalytics(), llm: llmOff() }, async (http) => {
    const r = await http("/api/agents/run", baseInput);
    assert.equal(r.status, 200);
    assert.ok(["complete", "partial", "failed"].includes(r.body.overallStatus));
    assert.equal(r.body.agents.at(-1).agentName, "synthesis");
    for (const a of r.body.agents) for (const k of ["agentName", "status", "findings", "metrics", "warnings"]) assert.ok(k in a, `${a.agentName}.${k}`);
  });
});

test("/api/analyze keeps {ticker, analysis, aiStatus, explanation, aiError}", async () => {
  await withServer({ analytics: fakeAnalytics(), llm: llmOff() }, async (http) => {
    const r = await http("/api/analyze", baseInput);
    for (const k of ["ticker", "analysis", "aiStatus", "explanation", "aiError"]) assert.ok(k in r.body, k);
    assert.equal(r.body.aiStatus, "fallback");
  });
});

test("report degrades gracefully when one analytics call fails", async () => {
  const analytics = fakeAnalytics({ marketRisk: async () => { throw Object.assign(new Error("benchmark data unavailable"), { status: 400 }); } });
  await withServer({ analytics, llm: llmOff() }, async (http) => {
    const r = await http("/api/report", baseInput);
    assert.equal(r.status, 200);
    assert.equal(r.body.overallStatus, "partial");
    assert.equal(r.body.agents.find((a) => a.agentName === "marketRisk").status, "failed");
  });
});

test("proxied routes preserve upstream 4xx and map outages to 503", async () => {
  const analytics = fakeAnalytics({
    trend: async (t) => { if (t === "NOPE") throw Object.assign(new Error("No price data found"), { status: 400, body: { error: "No price data found for 'NOPE'." } }); return { ticker: t }; },
    outlook: async () => { throw Object.assign(new Error("Analytics service unreachable"), { status: 503 }); },
  });
  await withServer({ analytics, llm: llmOff() }, async (http) => {
    const bad = await http("/api/trend/NOPE");
    assert.equal(bad.status, 400); assert.match(bad.body.error, /No price data/);
    assert.equal((await http("/api/trend/OK.NS")).status, 200);
    assert.equal((await http("/api/outlook/OK.NS")).status, 503);
    assert.equal((await http("/api/trend/bad%20t!")).status, 400);
    assert.equal((await http("/api/options/A.NS?strike=1&days=2")).status, 400);
    assert.equal((await http("/api/options/A.NS?strike=a&days=2&rate=0.05")).status, 400);
  });
});

test("T4: /api/report and /api/agents/run return a clean 400 for an unknown ticker, before any agent or LLM call", async () => {
  const err = Object.assign(new Error("No price data found for 'NOSUCH.NS'."), { status: 400 });
  const analytics = fakeAnalytics({ trend: async () => { throw err; } });
  const llm = fakeLLM([{}], { available: true });
  await withServer({ analytics, llm }, async (http) => {
    for (const route of ["/api/report", "/api/agents/run"]) {
      const r = await http(route, { ticker: "NOSUCH.NS", strike: 100, days: 30, rate: 0.05 });
      assert.equal(r.status, 400);
      assert.match(r.body.error, /No price data/);
    }
    assert.equal(analytics.calls.filter((c) => c.name === "options").length, 0);
    assert.equal(llm.requests.length, 0);
  });
});
