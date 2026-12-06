import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./helpers.js";
import { buildVoteRows, missingBanner, voteSummary, missingNames } from "../src/lib/outlookModel.js";

const stock = fixture("stock_outlook.json").outlook;
const trend = fixture("stock_trend.json");

test("three vote rows in a fixed order, taken from the server's votes", () => {
  const rows = buildVoteRows(stock, trend);
  assert.deepEqual(rows.map((r) => r.title), ["Price vs SMA50", "RSI (14)", "MACD histogram"]);
  assert.deepEqual(rows.map((r) => r.label), ["Bullish", "Neutral", "Bearish"]);
  assert.match(rows[0].detail, /^1,341\.60 vs 1,264\.61 · 6\.1% above$/);
  assert.match(rows[1].detail, /^54\.1 · bullish at 55 or above, bearish at 45 or below$/);
  assert.match(rows[2].detail, /^\u22127\.59 · sign of the histogram$/);
});

test("the benchmark card omits the price pair", () => {
  const rows = buildVoteRows(fixture("bench_outlook.json").outlook, fixture("bench_trend.json"), { withPrices: false });
  assert.match(rows[0].detail, /^\d+\.\d% above$/);
});

test("a vote the server could not compute shows Not available and a banner naming it", () => {
  const partial = { ...stock, score: 67, signals: stock.signals.filter((s) => s.name !== "macd") };
  const rows = buildVoteRows(partial, { ...trend, macd: null, macdSignal: null, macdHistogram: null });
  assert.equal(rows[2].label, "Not available");
  assert.equal(rows[2].detail, "Not available");
  assert.deepEqual(missingNames(rows), ["MACD"]);
  const b = missingBanner(rows, partial);
  assert.equal(b.lead, "MACD could not be computed.");
  assert.equal(b.tail, "The score rests on 2 of 3 votes.");
  assert.equal(missingBanner(buildVoteRows(stock, trend), stock), null);
});

test("fewer than two votes: no score is claimed", () => {
  const one = { label: "Neutral", score: null, signals: [{ name: "rsi14", vote: "neutral" }] };
  const rows = buildVoteRows(one, trend);
  assert.match(voteSummary(rows, one), /Fewer than two of the 3 votes/);
  assert.match(missingBanner(rows, one).tail, /no score is shown/);
});

test("the vote summary describes the real split and never claims agreement that is absent", () => {
  const rows = buildVoteRows(stock, trend);
  const s = voteSummary(rows, stock);
  assert.match(s, /1 bullish, 1 neutral and 1 bearish/);
  assert.ok(!/agree/i.test(s));
  const allNeutral = { label: "Neutral", score: 100, signals: ["price_vs_sma50", "rsi14", "macd"].map((name) => ({ name, vote: "neutral" })) };
  assert.match(voteSummary(buildVoteRows(allNeutral, trend), allNeutral), /3 of 3 votes are neutral\. The votes agree with each other, so alignment is 100 even though the outlook is Neutral\./);
});
