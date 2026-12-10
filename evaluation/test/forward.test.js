const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { logForward } = require("../forward_logger");
const { fakeAnalytics, fakeLLM } = require("../../server/test/helpers");

const llmReply = (req) => {
  if (req.name === "event_extraction") return { events: [] };
  if (req.name === "synthesis") return { overall: { text: "Mixed.", claimIds: ["technical.c1"] }, supporting: [], opposing: [], conflicts: [], limitations: [] };
  return { direction: "Neutral", direction_probabilities: { Bullish: 0.3, Bearish: 0.3, Neutral: 0.4 }, high_risk_probability: 0.3,
    predicted_volatility_5d: 0.2, reasoning: "Mixed evidence.", evidence_claim_ids: ["technical.c1"] };
};

test("forward logger saves timestamped entries with input hash before outcomes exist, and is idempotent", async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fwd-"));
  const analytics = fakeAnalytics();
  const llm = fakeLLM([llmReply]);
  const evidence = path.join(out, "evidence");
  const opts = { tickers: ["RELIANCE.NS"], liveAnalytics: analytics, llm, outRoot: out, evidenceRoot: evidence, thresholds: { "RELIANCE.NS": 0.2 }, now: () => new Date("2026-12-05T11:00:00Z") };
  const written = await logForward(opts);
  assert.equal(written.length, 1);
  for (const s of ["S2", "S3-nf"]) assert.ok(JSON.parse(fs.readFileSync(path.join(evidence, `${s}.jsonl`), "utf8").trim()).context, `${s} evidence saved`);
  const e = JSON.parse(fs.readFileSync(written[0], "utf8"));
  assert.equal(e.outcomes, null, "no outcome at logging time");
  assert.equal(e.decision_timestamp, "2026-12-05T11:00:00.000Z");
  assert.match(e.input_data_hash, /^[0-9a-f]{32}$/);
  assert.ok(e.case_id.startsWith("RELIANCE.NS|"));
  const ids = e.runs.map((r) => r.system_id);
  for (const s of ["S0", "S1", "S2", "S3", "S4-A", "S4-B-fwd", "S4-C-fwd"]) assert.ok(ids.includes(s), s);
  assert.equal(e.report.agents.length, 6);
  const s2 = e.runs.find((r) => r.system_id === "S2");
  assert.ok(s2.prediction, JSON.stringify(s2).slice(0, 300));
  // idempotent: second run writes nothing
  assert.equal((await logForward(opts)).length, 0);
  // all systems saw identical snapshots: the options endpoint was hit once
  assert.equal(analytics.calls.filter((c) => c.name === "options").length, 1);
});

test("forward logger does not save an entry when an LLM system fails, so it can be rerun", async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fwd-"));
  const llm = { model: "x", available: () => true, generateJson: async () => { throw new Error("quota"); } };
  const written = await logForward({ tickers: ["RELIANCE.NS"], liveAnalytics: fakeAnalytics(), llm, outRoot: out, thresholds: {} });
  assert.equal(written.length, 0);
});

test("forward logger survives a failing ticker and still logs the others", async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fwd-"));
  const analytics = fakeAnalytics({ outlook: async (t) => { if (t === "BAD.NS") throw new Error("no data"); return JSON.parse(JSON.stringify(require("../../server/test/helpers").fx("outlook_reliance"))); } });
  const written = await logForward({ tickers: ["BAD.NS", "RELIANCE.NS"], liveAnalytics: analytics, llm: fakeLLM([llmReply]), outRoot: out, thresholds: {} });
  assert.equal(written.length, 1);
});
