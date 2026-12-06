// Quota exhaustion must never hang /api/report: fail fast, fall back, report the reason.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createLLM, withDeadline, LLMDeadlineError } = require("../lib/llm");
const { buildReport } = require("../orchestrator/report");
const { fakeAnalytics, baseInput } = require("./helpers");

const quota429 = () => Object.assign(new Error('429 RESOURCE_EXHAUSTED. Please retry in 59.9s. "retryDelay":"59s"'), { status: 429 });

test("429 with a long retryDelay: report returns in < 30 s with synthesis.mode = fallback and a reason", async () => {
  let calls = 0;
  const llm = createLLM({ apiKey: "k", clientFactory: () => ({ models: { generateContent: async () => { calls++; throw quota429(); } } }) });
  const t0 = Date.now();
  const r = await buildReport(baseInput, { analytics: fakeAnalytics(), llm });
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 30000, `took ${elapsed} ms`);
  assert.equal(r.synthesis.mode, "fallback");
  assert.match(r.synthesis.fallbackReason, /LLM call failed/);
  assert.match(r.synthesis.fallbackReason, /429|RESOURCE_EXHAUSTED/);
  assert.equal(r.meta.mode, "fallback");
  assert.ok(calls >= 1 && calls <= 6, "no long retry loops: " + calls);
  assert.equal(r.agents.length, 6);
});

test("a hanging LLM is cut off by the shared deadline", async () => {
  const hang = { model: "m", available: () => true, generateJson: () => new Promise(() => {}) };
  const llm = withDeadline(hang, 100);
  const t0 = Date.now();
  await assert.rejects(llm.generateJson({}), (e) => e instanceof LLMDeadlineError);
  await assert.rejects(llm.generateJson({}), (e) => e instanceof LLMDeadlineError); // budget stays spent
  assert.ok(Date.now() - t0 < 1000);
});
