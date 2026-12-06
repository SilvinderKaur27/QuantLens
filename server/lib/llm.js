// Lazy, injectable LLM wrapper (Gemini). Importing this module never requires
// an API key; a missing key surfaces as LLMUnavailableError at call time.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const config = require("../config");
const { retry, withTimeout, isTransient } = require("./resilience");

class LLMUnavailableError extends Error { constructor(m) { super(m); this.name = "LLMUnavailableError"; } }
class LLMTruncatedError extends Error { constructor(m) { super(m); this.name = "LLMTruncatedError"; } }
class LLMDeadlineError extends Error { constructor(m) { super(m); this.name = "LLMDeadlineError"; } }
class LLMInvalidOutputError extends Error { constructor(m, raw) { super(m); this.name = "LLMInvalidOutputError"; this.raw = raw; } }

// Neutral lowercase JSON-schema-lite -> Gemini responseSchema (uppercase types).
function toGeminiSchema(s) {
  if (Array.isArray(s)) return s.map(toGeminiSchema);
  if (!s || typeof s !== "object") return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === "type" && typeof v === "string") out.type = v.toUpperCase();
    else if (k === "properties") out.properties = Object.fromEntries(Object.entries(v).map(([n, x]) => [n, toGeminiSchema(x)]));
    else if (k === "items") out.items = toGeminiSchema(v);
    else if (["description", "enum", "required", "minItems", "maxItems", "nullable"].includes(k)) out[k] = v;
  }
  return out;
}

const sha = (x) => crypto.createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");

/** Gemini 429s say "Please retry in 11.9s" / retryDelay "11s". Returns ms or null. */
function parseRetryDelayMs(error) {
  const m = /retry in ([\d.]+)s/i.exec(String(error?.message)) || /"retryDelay":"(\d+)s"/.exec(String(error?.message));
  return m ? Math.ceil(Number(m[1]) * 1000) + 1000 : null;
}

function createLLM(options = {}) {
  // Optional shared gate so every caller in this process stays under a requests-per-minute quota.
  const minIntervalMs = options.minIntervalMs || 0;
  let nextSlot = 0;
  const gate = async () => {
    if (!minIntervalMs) return;
    const now = Date.now();
    const start = Math.max(now, nextSlot);
    nextSlot = start + minIntervalMs;
    if (start > now) await new Promise((r) => setTimeout(r, start - now));
  };
  const model = options.model || config.gemini.model;
  const cacheDir = options.cacheDir || null;
  const clientFactory = options.clientFactory || ((apiKey) => {
    const { GoogleGenAI } = require("@google/genai"); // lazy
    return new GoogleGenAI({ apiKey });
  });
  let client = null;
  const getClient = () => {
    const apiKey = options.apiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) throw new LLMUnavailableError("GEMINI_API_KEY is not set; LLM features are unavailable.");
    if (!client) client = clientFactory(apiKey);
    return client;
  };
  const pricing = options.pricing || {
    inPerMTok: process.env.PRICE_IN_PER_MTOK ? Number(process.env.PRICE_IN_PER_MTOK) : null,
    outPerMTok: process.env.PRICE_OUT_PER_MTOK ? Number(process.env.PRICE_OUT_PER_MTOK) : null,
  };

  const cachePath = (key) => path.join(cacheDir, `${key}.json`);

  async function callOnce({ system, user, schema, temperature, maxOutputTokens }) {
    const ai = getClient();
    await gate();
    const started = Date.now();
    const response = await withTimeout(
      ai.models.generateContent({
        model,
        contents: user,
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(schema),
          temperature,
          maxOutputTokens,
        },
      }), config.timeouts.llmMs, "LLM call");
    const latencyMs = Date.now() - started;
    const finish = response?.candidates?.[0]?.finishReason;
    const usage = response?.usageMetadata || {};
    const tokens = { input: usage.promptTokenCount ?? null, output: usage.candidatesTokenCount ?? null };
    const text = response?.text;
    if (finish === "MAX_TOKENS") throw new LLMTruncatedError(`Output truncated at ${maxOutputTokens} tokens.`);
    if (!text) throw new LLMInvalidOutputError("Model returned no text.", "");
    let json;
    try { json = JSON.parse(text); } catch { throw new LLMInvalidOutputError("Model returned invalid JSON.", text.slice(0, 300)); }
    return { json, latencyMs, tokens };
  }

  /**
   * generateJson({name, promptVersion, system, user, schema, temperature, maxOutputTokens, cacheSalt})
   * -> {json, meta:{name, model, promptVersion, latencyMs, tokens, estimatedCost, cached, attempts}}
   */
  async function generateJson(req) {
    const { name = "llm", promptVersion = "unversioned", system, user, schema,
      temperature = 0, cacheSalt = "" } = req;
    let maxOutputTokens = req.maxOutputTokens || config.gemini.maxOutputTokens;
    const key = sha({ model, promptVersion, system, user, schema, temperature, cacheSalt });
    if (cacheDir) {
      try {
        const hit = JSON.parse(fs.readFileSync(cachePath(key), "utf8"));
        return { json: hit.json, meta: { ...hit.meta, cached: true } };
      } catch { /* miss */ }
    }
    let attempts = 0;
    const result = await retry(async () => {
      attempts++;
      try {
        return await callOnce({ system, user, schema, temperature, maxOutputTokens });
      } catch (e) {
        if (e instanceof LLMTruncatedError) maxOutputTokens = Math.min(maxOutputTokens * 2, 16384);
        throw e;
      }
    }, {
      ...config.retry,
      retries: req.retries ?? 2,
      maxMs: config.timeouts.llmMaxRetryWaitMs,
      delayFn: (e, attempt, d) => parseRetryDelayMs(e) ?? d,
      // A 429 that asks us to wait longer than the cap fails fast instead of blocking the caller.
      shouldRetry: (e) => {
        const wait = parseRetryDelayMs(e);
        if (wait !== null && wait > config.timeouts.llmMaxRetryWaitMs) return false;
        return e instanceof LLMTruncatedError || e instanceof LLMInvalidOutputError || isTransient(e);
      },
    });
    const cost = pricing.inPerMTok != null && pricing.outPerMTok != null && result.tokens.input != null
      ? (result.tokens.input * pricing.inPerMTok + (result.tokens.output || 0) * pricing.outPerMTok) / 1e6
      : null;
    const meta = { name, model, promptVersion, latencyMs: result.latencyMs, tokens: result.tokens,
      estimatedCost: cost, cached: false, attempts, inputHash: sha(user).slice(0, 16) };
    if (cacheDir) {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cachePath(key), JSON.stringify({ json: result.json, meta }));
    }
    return { json: result.json, meta };
  }

  return { model, generateJson, available: () => !!(options.apiKey || process.env.GEMINI_API_KEY) };
}

/**
 * Wrap an llm so that all calls in one report share a total time budget. The clock starts at the first call;
 * once it is spent (or a call outruns it) generateJson rejects with LLMDeadlineError so callers can fall back.
 */
function withDeadline(llm, totalMs = config.timeouts.llmTotalMs) {
  if (!llm) return llm;
  let t0 = null;
  return {
    ...llm,
    model: llm.model,
    available: () => (llm.available ? llm.available() : true),
    async generateJson(req) {
      if (t0 === null) t0 = Date.now();
      const left = totalMs - (Date.now() - t0);
      if (left <= 0) throw new LLMDeadlineError(`LLM time budget of ${totalMs} ms for this report is spent.`);
      return withTimeout(llm.generateJson(req), left, "LLM total budget").catch((e) => {
        if (e && e.name === "TimeoutError") throw new LLMDeadlineError(`LLM time budget of ${totalMs} ms for this report is spent.`);
        throw e;
      });
    },
  };
}

module.exports = { withDeadline, LLMDeadlineError, parseRetryDelayMs, createLLM, toGeminiSchema, LLMUnavailableError, LLMTruncatedError, LLMInvalidOutputError, sha };
