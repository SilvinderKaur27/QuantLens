const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { fakeAnalytics, fakeLLM, tmpDir } = require("./helpers");
const { createApp } = require("../app");
const { createReportStore } = require("../lib/reportStore");
const { createWatchlist } = require("../lib/watchlist");

async function withServer(extra, fn) {
  const app = createApp({ analytics: fakeAnalytics(), llm: fakeLLM([], { available: false }), store: createReportStore({ dir: tmpDir() }),
    watchlist: createWatchlist(path.join(tmpDir(), "w.json")), ...extra });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const call = async (p, body, method) => { const res = await fetch(`http://127.0.0.1:${server.address().port}${p}`, body === undefined && !method ? undefined : { method: method || "POST", headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return { status: res.status, body: await res.json() }; };
  try { await fn(call); } finally { server.close(); }
}

test("watchlist add/list/remove, dedupe, validation", async () => {
  await withServer({}, async (c) => {
    assert.deepEqual((await c("/api/watchlist")).body.tickers, []);
    await c("/api/watchlist", { ticker: "tcs.ns" }); await c("/api/watchlist", { ticker: "TCS.NS" });
    assert.deepEqual((await c("/api/watchlist")).body.tickers, ["TCS.NS"]);
    assert.equal((await c("/api/watchlist", { ticker: "bad ticker" })).status, 400);
    assert.deepEqual((await c("/api/watchlist/TCS.NS", undefined, "DELETE")).body.tickers, []);
  });
});

test("backtest summary / calibration read results/ and degrade cleanly when absent", async () => {
  const empty = tmpDir();
  await withServer({ resultsDir: empty }, async (c) => {
    assert.equal((await c("/api/backtest/summary")).body.available, false);
    assert.equal((await c("/api/calibration")).body.exposeCalibratedProbability, false);
  });
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, "scores_val.json"), JSON.stringify({ preliminary: true, systems: { S0: { accuracy: 0.3 } }, paired: {} }));
  await withServer({ resultsDir: dir }, async (c) => {
    const r = (await c("/api/backtest/summary")).body;
    assert.equal(r.available, true); assert.equal(r.splits.val.systems.S0.accuracy, 0.3); assert.match(r.disclaimer, /not evidence of predictive skill/i);
  });
});

test("calibratedProbability is withheld unless calibration.json explicitly allows it", async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, "calibration.json"), JSON.stringify({ exposeCalibratedProbability: false, reason: "Withheld: did not beat base rate", model: { bins: { 100: { p: 0.4 } } } }));
  await withServer({ resultsDir: dir }, async (c) => {
    const r = (await c("/api/outlook/RELIANCE.NS")).body;
    assert.ok(!("calibratedProbability" in r)); assert.equal(r.calibration.status, "withheld");
  });
  const dir2 = tmpDir();
  fs.writeFileSync(path.join(dir2, "calibration.json"), JSON.stringify({ exposeCalibratedProbability: true, model: { bins: { 100: { p: 0.4 } } } }));
  const analytics = fakeAnalytics({ outlook: async () => ({ ticker: "X", outlook: { label: "Bullish", score: 100 } }) });
  await withServer({ resultsDir: dir2, analytics }, async (c) => {
    assert.equal((await c("/api/outlook/X.NS")).body.calibratedProbability, 0.4);
  });
});

test("prices and options-chain routes proxy the analytics service", async () => {
  const analytics = fakeAnalytics({ prices: async (t, o) => ({ ticker: t, range: o.range, history: [] }), get: async (p, q) => ({ path: p, ...q, available: false }) });
  await withServer({ analytics }, async (c) => {
    assert.equal((await c("/api/prices/TCS.NS?range=1y")).body.range, "1y");
    const oc = (await c("/api/options-chain/TCS.NS")).body;
    assert.equal(oc.path, "/optionschain"); assert.equal(oc.available, false);
  });
});
