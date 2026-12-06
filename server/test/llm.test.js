const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { createLLM, toGeminiSchema, LLMTruncatedError, LLMInvalidOutputError } = require("../lib/llm");
const { tmpDir } = require("./helpers");

function client(responses) {
  const calls = [];
  let i = 0;
  return { calls, models: { generateContent: async (req) => { calls.push(req); const r = responses[Math.min(i++, responses.length - 1)]; if (r instanceof Error) throw r; return r; } } };
}
const ok = (obj, extra = {}) => ({ text: JSON.stringify(obj), candidates: [{ finishReason: "STOP" }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 }, ...extra });
const req = { name: "t", promptVersion: "t-v1", system: "s", user: "u", schema: { type: "object", properties: { a: { type: "string" } }, required: ["a"] }, retries: 2 };

test("importing llm never needs the SDK or a key; schema converts to Gemini types", () => {
  assert.deepEqual(toGeminiSchema({ type: "object", properties: { a: { type: "array", items: { type: "number" } } }, required: ["a"] }),
    { type: "OBJECT", properties: { a: { type: "ARRAY", items: { type: "NUMBER" } } }, required: ["a"] });
});

test("returns parsed JSON with version/latency/token metadata", async () => {
  const c = client([ok({ a: "x" })]);
  const llm = createLLM({ apiKey: "k", model: "m1", clientFactory: () => c });
  const { json, meta } = await llm.generateJson(req);
  assert.deepEqual(json, { a: "x" });
  assert.equal(meta.model, "m1"); assert.equal(meta.promptVersion, "t-v1");
  assert.deepEqual(meta.tokens, { input: 100, output: 20 });
  assert.equal(c.calls[0].config.temperature, 0);
  assert.equal(c.calls[0].config.responseSchema.type, "OBJECT");
});

test("truncated output is retried with a doubled token budget", async () => {
  const c = client([ok({ a: "cut" }, { candidates: [{ finishReason: "MAX_TOKENS" }] }), ok({ a: "full" })]);
  const llm = createLLM({ apiKey: "k", clientFactory: () => c });
  const { json } = await llm.generateJson({ ...req, maxOutputTokens: 100 });
  assert.equal(json.a, "full");
  assert.equal(c.calls[0].config.maxOutputTokens, 100);
  assert.equal(c.calls[1].config.maxOutputTokens, 200);
});

test("invalid JSON retried then reported, not swallowed", async () => {
  const bad = { text: "{not json", candidates: [{ finishReason: "STOP" }] };
  const c = client([bad]);
  const llm = createLLM({ apiKey: "k", clientFactory: () => c });
  await assert.rejects(llm.generateJson({ ...req, retries: 1 }), (e) => e instanceof LLMInvalidOutputError);
  assert.equal(c.calls.length, 2);
});

test("disk cache: second identical call is served from cache; salt separates repeats", async () => {
  const dir = tmpDir();
  const c = client([ok({ a: "1" }), ok({ a: "2" })]);
  const llm = createLLM({ apiKey: "k", cacheDir: dir, clientFactory: () => c });
  const a = await llm.generateJson(req);
  const b = await llm.generateJson(req);
  assert.equal(b.meta.cached, true); assert.deepEqual(b.json, a.json); assert.equal(c.calls.length, 1);
  const r2 = await llm.generateJson({ ...req, cacheSalt: "rep2" });
  assert.equal(r2.json.a, "2"); assert.equal(fs.readdirSync(dir).length, 2);
});

test("429 retry honours the server's retry delay and the gate spaces calls", async () => {
  const { parseRetryDelayMs } = require("../lib/llm");
  assert.equal(parseRetryDelayMs(new Error("Please retry in 11.9s.")), 12900);
  assert.equal(parseRetryDelayMs(new Error('"retryDelay":"11s"')), 12000);
  assert.equal(parseRetryDelayMs(new Error("other")), null);
  const c = client([ok({ a: "1" }), ok({ a: "2" })]);
  const llm = createLLM({ apiKey: "k", clientFactory: () => c, minIntervalMs: 60 });
  const t0 = Date.now();
  await llm.generateJson(req); await llm.generateJson({ ...req, cacheSalt: "x" });
  assert.ok(Date.now() - t0 >= 55);
});
