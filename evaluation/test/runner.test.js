const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { verifyFrozen, FrozenProtocolError, sha256File } = require("../lib/frozen");
const { runSystem, anonymize, SYSTEMS } = require("../systems");
const { bundleAnalytics } = require("../lib/bundleAnalytics");
const { fx, fakeLLM } = require("../../server/test/helpers");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "frz-"));
const reply = (over = {}) => (req) => ({ direction: "Bullish", direction_probabilities: { Bullish: 0.5, Bearish: 0.2, Neutral: 0.3 },
  high_risk_probability: 0.4, predicted_volatility_5d: 0.2, reasoning: "RSI is 39.04 with mixed signals.", evidence_claim_ids: [], ...over });

const bundle = () => ({ outlook: fx("outlook_reliance"), options: fx("options_reliance"), marketRisk: fx("marketrisk_reliance") });
const ctx = (llm, extra = {}) => ({ case: { ticker: "RELIANCE.NS", decision_timestamp: "t", asOf: "2025-06-01" },
  analytics: bundleAnalytics({ ticker: "RELIANCE.NS", bundle: bundle() }), llm, thresholds: { "RELIANCE.NS": 0.2 },
  options: { strike: 1400, days: 30, rate: 0.05, dividendYield: 0 }, benchmark: "^NSEI", anonymize: true, repeat: 0, ...extra });

test("frozen guard (Node): missing file, matching hashes, tampering, CRLF-insensitive", () => {
  const root = tmp();
  const f = path.join(root, "a.txt");
  fs.writeFileSync(f, "line1\nline2\n");
  const frozenPath = path.join(root, "FROZEN.json");
  assert.throws(() => verifyFrozen({ root, frozenPath }), FrozenProtocolError);
  fs.writeFileSync(frozenPath, JSON.stringify({ files: { "a.txt": sha256File(f) } }));
  assert.ok(verifyFrozen({ root, frozenPath }));
  fs.writeFileSync(f, "line1\r\nline2\r\n");                       // same content, CRLF
  assert.ok(verifyFrozen({ root, frozenPath }));
  fs.writeFileSync(f, "changed\n");
  assert.throws(() => verifyFrozen({ root, frozenPath }), /a\.txt \(changed\)/);
});

test("test-split run refuses to start without a matching FROZEN.json (CLI)", () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, "..", "run_systems.js"), "--split", "test", "--systems", "S1", "--mock", "--limit", "1"], { encoding: "utf8" });
  const frozenExists = fs.existsSync(path.join(__dirname, "..", "..", "results", "FROZEN.json"));
  if (!frozenExists) { assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED/); }
  else assert.notEqual(r.status, 1);   // with a valid freeze the guard passes (not exit 1 = crash)
});

test("S1 returns a valid record; probabilities and risk flag recorded; no ticker/date leaks to the LLM", async () => {
  const llm = fakeLLM([reply()]);
  const rec = await runSystem("S1", ctx(llm));
  assert.equal(rec.error, null); assert.equal(rec.invalid, false);
  assert.equal(rec.prediction.direction, "Bullish");
  assert.equal(rec.prediction.high_risk, false);
  assert.equal(rec.fidelity_ok, true);
  const sent = llm.requests[0].user;
  assert.ok(!/RELIANCE|NSEI|2025-0\d-\d\d/.test(sent), "ticker and ISO dates are masked");
  assert.equal(llm.requests[0].temperature, 0);
  assert.equal(rec.prompt_version, "classify-v1.0");
});

test("invalid model output is flagged, not repaired", async () => {
  const rec = await runSystem("S1", ctx(fakeLLM([reply({ direction_probabilities: { Bullish: 0.9, Bearish: 0.9, Neutral: 0.9 } })])));
  assert.equal(rec.invalid, true); assert.equal(rec.prediction, null);
  const bad = await runSystem("S1", ctx(fakeLLM([reply({ direction: "Sideways" })])));
  assert.equal(bad.invalid, true);
});

test("LLM error becomes an error record (counted as failure), never a silent default", async () => {
  const rec = await runSystem("S1", ctx(fakeLLM([new Error("quota exceeded")])));
  assert.match(rec.error, /quota exceeded/); assert.equal(rec.prediction, null);
});

test("S3q cites valid claim ids; invented ids are flagged; S4-C sends no conflicts; S4-B drops marketRisk", async () => {
  const llm = fakeLLM([(req) => reply({ evidence_claim_ids: ["technical.c1"] })(req)]);
  const rec = await runSystem("S3q", ctx(llm));
  assert.equal(rec.claim_ids_valid, true);
  assert.deepEqual(rec.agents_used.map((x) => x.split(":")[0]), ["technical", "options", "riskScenario", "marketRisk"]);
  const bad = await runSystem("S3q", ctx(fakeLLM([reply({ evidence_claim_ids: ["technical.c999"] })])));
  assert.equal(bad.claim_ids_valid, false);
  const c = fakeLLM([reply({ evidence_claim_ids: ["technical.c1"] })]);
  await runSystem("S4-C", ctx(c));
  assert.deepEqual(JSON.parse(c.requests[0].user.split("\n")[1]).conflicts, []);
  const b = await runSystem("S4-B", ctx(fakeLLM([reply({ evidence_claim_ids: ["technical.c1"] })])));
  assert.ok(!b.agents_used.some((x) => x.startsWith("marketRisk")));
});

test("forward-only systems are marked and cannot run on the historical bundle (no news/fundamentals)", async () => {
  assert.ok(SYSTEMS.S2.forwardOnly && SYSTEMS.S3.forwardOnly && SYSTEMS["S4-A"].forwardOnly);
  const rec = await runSystem("S2", ctx(fakeLLM([reply()])));
  assert.match(rec.error, /historical news is not available/);
});

test("anonymize masks tickers, benchmark and dates", () => {
  const out = anonymize({ a: "RELIANCE.NS vs ^NSEI on 2025-03-14T10:00:00Z", b: "Nifty up" }, ["RELIANCE.NS", "^NSEI"], ["Nifty"]);
  assert.equal(out.a, "the instrument vs the benchmark on [date]");
  assert.equal(out.b, "the instrument up");
});
