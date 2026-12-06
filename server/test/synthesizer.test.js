const test = require("node:test");
const assert = require("node:assert/strict");
const { fakeLLM } = require("./helpers");
const { synthesize, buildPayload } = require("../orchestrator/synthesizer");

const agents = [
  { agentName: "technical", status: "completed", metrics: { rsi: 71.34, outlookLabel: "Bullish" }, warnings: ["Price data is stale."],
    claims: [{ id: "technical.c1", text: "RSI is 71.34, above 70, indicating potentially overbought conditions.", stance: "risk", evidence: [] },
      { id: "technical.c2", text: "Indicator outlook: Bullish, alignment score 67/100 (a heuristic, not a probability).", stance: "bullish", evidence: [] }],
    findings: [] },
  { agentName: "news", status: "failed", metrics: {}, claims: [], warnings: ["quota"], findings: [] },
];
const conflicts = [{ id: "trend_bullish_vs_rsi_overbought", severity: "medium", agents: ["technical"], description: "Technical outlook is Bullish but RSI is 71.34 (above 70, overbought).", evidence: [], claimIds: ["technical.c1"] }];
const outlook = { label: "Bullish", score: 67, signalsAvailable: 3, signalsExpected: 3 };

const good = {
  overall: { text: "Indicators lean Bullish (alignment 67/100, a heuristic) but RSI is 71.34.", claimIds: ["technical.c2", "technical.c1"] },
  supporting: [{ text: "The indicator outlook is Bullish.", claimIds: ["technical.c2"] }],
  opposing: [{ text: "RSI of 71.34 is overbought.", claimIds: ["technical.c1"] }],
  conflicts: [{ text: "Bullish outlook conflicts with overbought RSI.", claimIds: ["trend_bullish_vs_rsi_overbought"], conflictId: "trend_bullish_vs_rsi_overbought" }],
  limitations: [{ text: "The news agent failed.", claimIds: ["w.news.1"] }],
};
const clone = (x) => JSON.parse(JSON.stringify(x));

test("valid LLM output -> mode llm, both checks pass, one attempt, temperature 0", async () => {
  const llm = fakeLLM([good]);
  const s = await synthesize({ agents, conflicts, outlook, llm });
  assert.equal(s.mode, "llm");
  assert.equal(s.attempts, 1);
  assert.ok(s.checks.fidelity.ok && s.checks.claimIds.ok);
  assert.equal(llm.requests[0].temperature, 0);
  assert.equal(llm.requests[0].promptVersion, s.promptVersion);
});

test("input contains only agent outputs and conflicts (no raw client data)", async () => {
  const llm = fakeLLM([good]);
  await synthesize({ agents, conflicts, outlook, llm });
  const user = llm.requests[0].user;
  assert.match(user, /technical\.c1/);
  assert.match(user, /trend_bullish_vs_rsi_overbought/);
});

test("invented number -> retry with error fed back -> success on second attempt", async () => {
  const bad = clone(good);
  bad.overall.text = "RSI is 99.9 which is extreme.";
  const llm = fakeLLM([bad, good]);
  const s = await synthesize({ agents, conflicts, outlook, llm });
  assert.equal(s.mode, "llm");
  assert.equal(s.attempts, 2);
  assert.match(llm.requests[1].user, /Numbers not found in the input[^]*99\.9/);
  assert.equal(s.attemptsLog[0].fidelityOk, false);
});

test("unknown claim id twice -> deterministic fallback", async () => {
  const bad = clone(good);
  bad.supporting[0].claimIds = ["technical.c99"];
  const llm = fakeLLM([bad, bad]);
  const s = await synthesize({ agents, conflicts, outlook, llm });
  assert.equal(s.mode, "fallback");
  assert.match(s.fallbackReason, /failed validation/);
  assert.ok(s.checks.fidelity.ok && s.checks.claimIds.ok, "fallback template passes its own checks");
  assert.equal(llm.requests.length, 2);
});

test("statement without claim ids is rejected", async () => {
  const bad = clone(good);
  bad.opposing[0].claimIds = [];
  const s = await synthesize({ agents, conflicts, outlook, llm: fakeLLM([bad, bad]) });
  assert.equal(s.mode, "fallback");
});

test("LLM errors / unavailable -> fallback, never throws", async () => {
  const s1 = await synthesize({ agents, conflicts, outlook, llm: fakeLLM([new Error("503")]) });
  assert.equal(s1.mode, "fallback");
  const s2 = await synthesize({ agents, conflicts, outlook, llm: fakeLLM([], { available: false }) });
  assert.equal(s2.mode, "fallback");
  assert.match(s2.fallbackReason, /unavailable/);
  const s3 = await synthesize({ agents, conflicts, outlook, llm: null });
  assert.equal(s3.mode, "fallback");
});

test("fallback preserves conflicts and cites only valid ids", async () => {
  const s = await synthesize({ agents, conflicts, outlook, llm: null });
  assert.equal(s.conflicts.length, 1);
  assert.equal(s.conflicts[0].conflictId, "trend_bullish_vs_rsi_overbought");
  assert.ok(s.opposing.some((o) => o.claimIds.includes("technical.c1")));
  assert.match(s.overall.text, /not a probability/);
});

test("all agents failed -> fallback without calling the LLM", async () => {
  const llm = fakeLLM([good]);
  const s = await synthesize({ agents: [{ agentName: "technical", status: "failed", metrics: {}, claims: [], warnings: ["x"] }], conflicts: [], outlook: null, llm });
  assert.equal(s.mode, "fallback");
  assert.equal(llm.requests.length, 0);
});

test("payload exposes warning ids the model may cite", () => {
  const p = buildPayload(agents, conflicts, outlook);
  assert.deepEqual(p.warnings.map((w) => w.id), ["w.technical.1", "w.news.1"]);
});
