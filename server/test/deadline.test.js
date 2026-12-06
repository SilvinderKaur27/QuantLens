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
  assert.equal(r.synthesis.fallbackReason, "AI service quota reached; rule-based summary shown.");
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

const rawJson429 = JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED",
  message: "You exceeded your current quota. Visit https://generativelanguage.googleapis.com/v1beta/models ... Please retry in 59s." } });

test("raw provider error text never appears in user-facing report fields (it is kept only in meta.debug)", async () => {
  const mk = (err) => createLLM({ apiKey: "k", clientFactory: () => ({ models: { generateContent: async () => { throw err; } } }) });
  const errs = [Object.assign(new Error(rawJson429), { status: 429 }),
    new Error("Request to https://generativelanguage.googleapis.com failed: socket hang up")];
  const expected = ["AI service quota reached", "AI service unavailable"];
  for (let i = 0; i < errs.length; i++) {
    const r = await buildReport(baseInput, { analytics: fakeAnalytics(), llm: mk(errs[i]) });
    const { meta, ...visible } = r;
    const { debug, ...metaRest } = meta;
    const text = JSON.stringify({ ...visible, meta: metaRest });
    assert.ok(!/RESOURCE_EXHAUSTED|googleapis|socket hang up/i.test(text), "leak in: " + text.match(/.{40}(RESOURCE_EXHAUSTED|googleapis).{20}/i));
    assert.ok(r.synthesis.fallbackReason.startsWith(expected[i]), r.synthesis.fallbackReason);
    assert.ok(r.synthesis.fallbackReason.endsWith("rule-based summary shown."));
    const news = r.agents.find((a) => a.agentName === "news");
    assert.equal(news.status, "partial");
    assert.ok(news.warnings.some((w) => w.startsWith(expected[i])));
    assert.ok(Array.isArray(debug) && debug.length > 0, "raw error kept in meta.debug");
  }
});
