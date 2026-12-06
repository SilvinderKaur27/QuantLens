// Report T6: a 5 % rate typed in the UI reaches the backend as 0.05.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { pathToFileURL } = require("url");
const { fakeAnalytics, fakeLLM, tmpDir } = require("./helpers");
const { createApp } = require("../app");
const { createReportStore } = require("../lib/reportStore");

async function listen(app) {
  return new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
}

test("T6: UI percent 5 converts to API decimal 0.05 and arrives at the analytics service unchanged", async () => {
  const { percentToDecimal } = await import(pathToFileURL(path.join(__dirname, "..", "..", "client", "src", "rate.js")).href);
  assert.equal(percentToDecimal(5), 0.05);
  assert.equal(percentToDecimal("5"), 0.05);

  const analytics = fakeAnalytics();
  const app = createApp({ store: createReportStore({ dir: tmpDir() }), analytics, llm: fakeLLM([], { available: false }) });
  const server = await listen(app);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // /api/report path (what the dashboard posts)
    const res = await fetch(`${base}/api/report`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticker: "RELIANCE.NS", strike: 1500, days: 30, rate: percentToDecimal(5), includeNews: false }),
    });
    assert.equal(res.status, 200);
    const optionCalls = analytics.calls.filter((c) => c.name === "options");
    assert.ok(optionCalls.length >= 1, "options agent called analytics.options");
    assert.equal(optionCalls[0].args[0].rate, 0.05);

    // /api/options path (query string proxied to Flask)
    await fetch(`${base}/api/options/RELIANCE.NS?strike=1500&days=30&rate=${percentToDecimal(5)}`);
    const get = analytics.calls.filter((c) => c.name === "get" && c.args[0] === "/options");
    assert.equal(get.length, 1);
    assert.equal(Number(get[0].args[1].rate), 0.05);
  } finally { server.close(); }
});
