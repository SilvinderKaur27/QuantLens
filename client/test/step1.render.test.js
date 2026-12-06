import test, { after } from "node:test";
import assert from "node:assert/strict";
import { render, analysisData, closeLoader } from "./helpers.js";

after(closeLoader);

test("header is renamed to QuantLens with no StockLens left", async () => {
  const html = await render("/src/components/Header.jsx", { page: "analyze", onNavigate() {} });
  assert.match(html, /QuantLens/);
  assert.ok(!/StockLens/i.test(html));
  assert.match(html, /aria-current="page"/);
  assert.match(html, /Educational tool · MCP511 · PEC Chandigarh/);
});

test("input bar has the five fields, the sent-as hint and the example tickers", async () => {
  const html = await render("/src/components/InputBar.jsx", {
    values: { ticker: "RELIANCE.NS", marketTicker: "^NSEI", strike: "1350", days: "30", rate: "5" },
    onChange() {}, onSubmit() {}, loading: false, errors: {},
  });
  for (const l of ["Stock ticker", "Benchmark ticker", "Option strike", "Days to expiry", "Risk-free rate (%)"]) assert.match(html, new RegExp(l.replace(/[()]/g, "\\$&")));
  assert.match(html, /Assumption · sent as 0\.05/);
  for (const t of ["TCS.NS", "INFY.NS", "HDFCBANK.NS", "ITC.NS", "SBIN.NS"]) assert.match(html, new RegExp(t));
  assert.match(html, />Analyze</);
});

test("the Analyze button is disabled while a run is in progress", async () => {
  const html = await render("/src/components/InputBar.jsx", {
    values: { ticker: "A", marketTicker: "B", strike: "1", days: "1", rate: "5" }, onChange() {}, onSubmit() {}, loading: true,
  });
  assert.match(html, /<button[^>]*disabled[^>]*>Analyzing/);
});

test("a field error renders under the field with only the safe text", async () => {
  const html = await render("/src/components/InputBar.jsx", {
    values: { ticker: "RELIANC.NS", marketTicker: "^NSEI", strike: "1350", days: "30", rate: "5" },
    onChange() {}, onSubmit() {}, loading: false, errors: { ticker: "Check the ticker, for example RELIANCE.NS." },
  });
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /Check the ticker, for example RELIANCE\.NS\./);
});

test("confidence outlook shows two cards, each with a score out of 100 and three vote rows", async () => {
  const html = await render("/src/components/ConfidenceOutlook.jsx", { data: analysisData() });
  assert.match(html, /Confidence outlook/);
  assert.equal((html.match(/Indicator alignment score/g) || []).length, 2);
  assert.equal((html.match(/class="vote"/g) || []).length, 6);
  for (const t of ["Price vs SMA50", "RSI \\(14\\)", "MACD histogram"]) assert.equal((html.match(new RegExp(t, "g")) || []).length, 2);
  assert.match(html, /<span class="score-n">100<\/span>/);
  assert.match(html, /<span class="score-n">67<\/span>/);
  assert.match(html, /Not a probability/);
  assert.match(html, /Calculated · Python/);
});
