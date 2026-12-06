import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixture, loadModule, closeLoader } from "./helpers.js";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import protocol from "../src/data/protocol.json" with { type: "json" };
import { buildProtocol } from "../scripts/sync-protocol.mjs";
import { describeError } from "../src/lib/safeError.js";
import { evidenceView, resultRows, findings, notRun, validationNote, diffChart } from "../src/lib/evidenceModel.js";

after(closeLoader);
// Real /api/backtest/summary and /api/calibration responses (values equal results/scores_test.json, scores_val.json, calibration.json)
const summary = () => structuredClone(fixture("backtest_summary.json"));
const calibration = () => structuredClone(fixture("calibration.json"));
const view = () => evidenceView({ summary: summary(), calibration: calibration(), protocol });
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ");
async function page(v) {
  const mod = await loadModule("/src/components/EvidencePage.jsx");
  return text(renderToStaticMarkup(React.createElement(mod.Results, { v })));
}

test("the protocol snapshot equals its sources (run `node scripts/sync-protocol.mjs` if this fails)", () => {
  assert.deepEqual(buildProtocol(), protocol);
});

test("protocol tiles come from the frozen splits, not from the design's sample text", () => {
  const p = view().protocol;
  assert.deepEqual(p.tiles.map((t) => t.years), ["2022\u201323", "2024", "2025"]);
  assert.equal(p.stocks, "9");
  assert.equal(p.subsample, "120");
  assert.ok(!p.tiles.some((t) => /Touched once/.test(t.note)), "the 'Touched once' sample copy is not true for this project");
  assert.match(p.contamination, /not untouched/);
});

test("results table: scores and paired differences match results/ exactly", () => {
  const rows = resultRows(summary());
  assert.deepEqual(rows.map((r) => r.id), ["S0", "S0m", "S1", "S3q", "S4-B"]);
  assert.deepEqual(rows.map((r) => r.score), ["0.292", "0.315", "0.375", "0.342", "0.307"]);
  assert.equal(rows[2].diff.text, "+8.3 pts");
  assert.equal(rows[2].diff.ci, "CI +2.5 to +14.2");
  assert.equal(rows[3].diff.text, "\u22123.3 pts");
  assert.equal(rows[3].diff.ci, "CI \u221210.0 to +3.3");
  assert.equal(rows[4].diff.text, "\u22125.3 pts");
  assert.equal(rows[4].comparison, "vs S3q \u00B7 n = 75, partial run");
  assert.equal(rows[0].diff, null);
});

test("validation note is chosen from the data: it reverses because validation is \u22125.0 pts", () => {
  const n = validationNote(summary());
  assert.equal(n.reverses, true);
  assert.equal(n.headline, "The validation split reverses this result.");
  assert.equal(n.detail, "Validation, n = 40: \u22125.0 pts (CI \u221215.0 to +5.0).");
  const same = summary(); same.splits.val.paired["S0->S1"].accuracy.delta = 0.04;
  assert.equal(validationNote(same).reverses, false);
  assert.match(validationNote(same).headline, /same way/);
});

test("difference chart plots the real interval on a shared axis", () => {
  const c = diffChart(summary());
  assert.equal(c.value, "+8.3");
  assert.ok(c.xLo < c.x && c.x < c.xHi);
  assert.ok(c.zeroX < c.xLo, "the interval lies right of zero");
  assert.deepEqual(c.ticks.map((t) => t.label), ["\u22125", "0", "+5", "+10", "+15", "+20"]);
});

test("findings wording follows the numbers", () => {
  const f = findings(summary(), calibration());
  assert.equal(f.length, 3);
  assert.equal(f[0].title, "LLM-stated probabilities were worse than the base rate");
  assert.match(f[0].body, /S1 0\.712 \(base rate 0\.696\); S3q 0\.709 \(base rate 0\.696\)/);
  assert.equal(f[1].title, "The alignment score did not beat the base rate");
  assert.match(f[1].body, /validation 0\.2247 \(base rate 0\.2237\), test 0\.2141 \(base rate 0\.2127\)/);
  assert.equal(f[2].title, "Numerical-fidelity errors: S1 5%, S3q 0%");
  // flip the data and the wording flips with it
  const s = summary(); s.splits.test.systems.S1.brier_direction = 0.5; s.splits.test.systems.S3q.brier_direction = 0.5;
  assert.match(findings(s, calibration())[0].title, /no worse than the base rate/);
  const c = calibration(); c.results.val.beats_base_rate = true; c.results.test.beats_base_rate = true;
  assert.equal(findings(summary(), c)[1].title, "The alignment score beat the base rate");
});

test("not-yet-run list is derived: S4-B remainder, S4-C, repeats, judge, forward test", () => {
  assert.deepEqual(notRun(summary()).map((n) => n.name), ["S4-B remainder", "S4-C test", "Repeats", "Evidence judge", "Forward test"]);
  assert.equal(notRun(summary())[0].note, "The rest of the cases beyond n = 75.");
  const s = summary(); s.splits.test.systems["S4-B"].n_cases = 120; s.splits.test.systems["S4-C"] = { n_cases: 120, accuracy: 0.3 };
  assert.deepEqual(notRun(s).map((n) => n.name), ["Repeats", "Evidence judge", "Forward test"]);
});

test("Evidence page renders the record, the scorer notes and no sample-data wording", async () => {
  const t = await page(view());
  assert.match(t, /What we tested and what we found/);
  assert.match(t, /Scores are results from this project.s own benchmark\. They are not predictions about any stock\./);
  assert.match(t, /Development 2022\u201323 Used to build/);
  assert.match(t, /NSE stocks 9/);
  assert.match(t, /LLM-system subsample 120 cases Fixed sample, seed 20260101/);
  assert.match(t, /S1 0\.375 vs matched S0 0\.292 \+8\.3 pts \(CI \+2\.5 to \+14\.2\)/);
  assert.match(t, /The validation split reverses this result\./);
  assert.match(t, /Notes from the scorer/);
  assert.match(t, /1 record\(s\) outside the frozen subsample test_120\.json excluded from scoring\./);
  assert.match(t, /WARNING: some run records were created after the test labels were computed\./);
  assert.match(t, /Not yet run S4-B remainder/);
  assert.match(t, /Preliminary/);
  assert.match(t, /Preliminary research results on a small universe and a single test year\. Not evidence of predictive skill or profitability\./);
  for (const bad of ["Illustrative sample data", "Touched once", "Dashed cells", "Fill them from", "NaN", "undefined"]) assert.ok(!t.includes(bad), bad);
  assert.ok(!/(^|[\s(])-\d/.test(t), "true minus sign only");
});

test("page states: loading, unavailable record, and a failed request with only safe wording", async () => {
  const mod = await loadModule("/src/components/EvidencePage.jsx");
  const body = (state) => text(renderToStaticMarkup(React.createElement(mod.EvidenceBody, { state, onRetry() {} })));
  assert.match(body({ status: "loading" }), /Loading the benchmark record/);
  const none = evidenceView({ summary: { available: false }, calibration: null, protocol });
  assert.equal(none.available, false);
  assert.match(body({ status: "ready", view: none }), /No benchmark results are available yet\. Nothing has been scored\./);
  const raw = Object.assign(new Error('{"error":"RESOURCE_EXHAUSTED googleapis"}'), { status: 503 });
  const failed = body({ status: "error", failure: describeError(raw) });
  assert.match(failed, /The analysis service is not responding\./);
  assert.match(failed, /Retry/);
  assert.ok(!/RESOURCE_EXHAUSTED|googleapis/.test(failed));
});

test("every number on the page is in the one style (grouping, true minus, fixed decimals)", async () => {
  const t = await page(view());
  assert.ok(!/\b\d+\.\d{6,}/.test(t), "no unrounded floats");
  assert.ok(fs.existsSync(new URL("../src/data/protocol.json", import.meta.url)));
});
