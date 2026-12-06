// System definitions shared by the historical runner and the forward logger, so every system sees the
// same numbers. S0 is rule-based (Python / mapping below); the rest call the LLM through server/lib/llm.
const crypto = require("crypto");
const path = require("path");
const classify = require("../server/prompts/classify");
const { runAgents } = require("../server/orchestrator/runAnalysis");
const { detectConflicts } = require("../server/orchestrator/conflicts");
const { buildPayload } = require("../server/orchestrator/synthesizer");
const { checkFidelity } = require("../server/lib/fidelity");
const { compile } = require("../server/lib/validate");

const validateOutput = compile(classify.schema);
const sha = (x) => crypto.createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");

/** system id -> how it is built */
const SYSTEMS = {
  S1: { kind: "bundle", news: false },
  S2: { kind: "bundle", news: true, forwardOnly: true },
  S3q: { kind: "agents", include: { fundamental: false, news: false }, conflicts: true },
  S3: { kind: "agents", include: {}, conflicts: true, forwardOnly: true },
  "S4-A": { kind: "agents", include: { news: false }, conflicts: true, forwardOnly: true },
  "S4-B": { kind: "agents", include: { marketRisk: false, fundamental: false, news: false }, conflicts: true },     // S3q minus marketRisk
  "S4-B-fwd": { kind: "agents", include: { marketRisk: false }, conflicts: true, forwardOnly: true },              // S3 minus marketRisk
  "S4-C": { kind: "agents", include: { fundamental: false, news: false }, conflicts: false },                     // S3q without conflicts
  "S4-C-fwd": { kind: "agents", include: {}, conflicts: false, forwardOnly: true },
};

// ---- anonymisation (reduces, does not eliminate, recognition of instruments and dates) ----
function anonymize(obj, tickers = [], extraNames = []) {
  let s = JSON.stringify(obj);
  for (const t of [...tickers, ...extraNames].sort((a, b) => b.length - a.length)) {
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(esc, "g"), t.startsWith("^") ? "the benchmark" : "the instrument");
  }
  s = s.replace(/\b\d{4}-\d{2}-\d{2}(T[\d:.+Z-]*)?\b/g, "[date]");
  return JSON.parse(s);
}

function volatilityReference(bundle, ticker, thresholds) {
  const hv20 = bundle.outlook?.indicators?.hv20 ?? null;
  const thr = thresholds?.[ticker] ?? null;
  return { hv20, hv20_threshold: thr, hv20_above_threshold: hv20 != null && thr != null ? hv20 > thr : null,
    note: "hv20 = 20-session annualised historical volatility; threshold = instrument's 75th percentile in the calibration period." };
}

function bundlePayload(bundle, ticker, thresholds) {
  const o = bundle.outlook, op = bundle.options, mr = bundle.marketRisk;
  return {
    technical: { outlook: o.outlook, indicators: o.indicators, uncertainty: o.uncertainty },
    marketRisk: { metrics: mr.metrics, benchmarkOutlook: mr.benchmarkOutlook },
    options: { call: op.call, put: op.put, inputs: op.inputs, assumptions: op.assumptions, scenarios: op.scenarios },
    volatilityReference: volatilityReference(bundle, ticker, thresholds),
  };
}

function collectClaimIds(payload) {
  return new Set((payload.agents || []).flatMap((a) => a.claims.map((c) => c.id)));
}

function normalise(json) {
  const p = json.direction_probabilities;
  const sum = p.Bullish + p.Bearish + p.Neutral;
  const okProbs = [p.Bullish, p.Bearish, p.Neutral].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) && Math.abs(sum - 1) <= 0.01;
  const okRisk = Number.isFinite(json.high_risk_probability) && json.high_risk_probability >= 0 && json.high_risk_probability <= 1;
  return okProbs && okRisk;
}

/**
 * runSystem(systemId, ctx) -> run-record fields (without bookkeeping ids).
 * ctx: { case:{ticker, decision_timestamp, asOf}, analytics, llm, thresholds, anonymize, repeat, news }
 */
async function runSystem(systemId, ctx) {
  const def = SYSTEMS[systemId];
  if (!def) throw new Error(`Unknown system ${systemId}`);
  const { case: c, analytics, llm, thresholds } = ctx;
  const started = Date.now();
  const record = { system_id: systemId, prompt_version: classify.VERSION, model_version: llm.model, error: null, invalid: false,
    prediction: null, probabilities: null, risk_flags: [], evidence_references: [], tokens: null, estimated_cost: null,
    cached: false, fidelity_ok: null, claim_ids_valid: null, latency_ms: null };
  try {
    const [outlook, options, marketRisk] = await Promise.all([
      analytics.outlook(c.ticker, { asOf: c.asOf }),
      analytics.options({ ticker: c.ticker, strike: ctx.options.strike, days: ctx.options.days, rate: ctx.options.rate,
        dividendYield: ctx.options.dividendYield, asOf: c.asOf }),
      analytics.marketRisk(c.ticker, { asOf: c.asOf }),
    ]);
    const bundle = { outlook, options, marketRisk };
    let payload, mode, agentsUsed = null;
    if (def.kind === "bundle") {
      payload = bundlePayload(bundle, c.ticker, thresholds);
      mode = def.news ? "bundle+news" : "bundle";
      if (def.news) {
        const n = ctx.news || (await analytics.news(c.ticker, { asOf: c.asOf, days: 14, limit: 10 }));
        payload.news = (n.articles || []).map((a) => ({ text: a.text, published_at: a.published_at, source: a.source }));
      }
    } else {
      const input = { ticker: c.ticker, strike: ctx.options.strike, days: ctx.options.days, rate: ctx.options.rate,
        dividendYield: ctx.options.dividendYield, asOf: c.asOf, marketTicker: ctx.benchmark };
      const agents = await runAgents(input, { analytics, llm }, { include: def.include });
      const conflicts = def.conflicts ? detectConflicts(agents) : [];
      payload = { ...buildPayload(agents, conflicts, outlook.outlook), volatilityReference: volatilityReference(bundle, c.ticker, thresholds) };
      mode = def.conflicts ? "agents" : "agents-no-conflicts";
      agentsUsed = agents.map((a) => `${a.agentName}:${a.status}`);
    }
    const hashInput = anonymizeIf(payload, ctx, c);
    record.input_data_hash = sha(payload).slice(0, 32);
    const { json, meta } = await llm.generateJson({
      name: `classify:${systemId}`, promptVersion: classify.VERSION, system: classify.system(mode),
      user: classify.buildUser(hashInput), schema: classify.schema, temperature: 0, cacheSalt: ctx.repeat ? `rep${ctx.repeat}` : "",
    });
    record.latency_ms = meta.latencyMs; record.estimated_cost = meta.estimatedCost; record.tokens = meta.tokens;
    record.cached = !!meta.cached; record.model_version = meta.model; record.prompt_version = meta.promptVersion;

    const v = validateOutput(json);
    if (!v.ok || !normalise(json)) {
      record.invalid = true;
      record.error = null;
      record.invalid_reason = v.ok ? "probabilities out of range or not summing to 1" : v.errors.join("; ");
      record.raw = json;
      return record;
    }
    const ids = collectClaimIds(payload);
    const cited = json.evidence_claim_ids || [];
    record.claim_ids_valid = def.kind === "agents" ? cited.every((id) => ids.has(id)) && cited.length > 0 : null;
    // the model's own declared estimates (probabilities, volatility) are allowed to be restated
    record.fidelity_ok = checkFidelity(json.reasoning, { input: hashInput, ownEstimates: [json.direction_probabilities, json.high_risk_probability, json.predicted_volatility_5d] }).ok;
    record.prediction = {
      direction: json.direction, high_risk: json.high_risk_probability >= 0.5,
      predicted_volatility_5d: json.predicted_volatility_5d, reasoning: json.reasoning,
    };
    record.probabilities = { direction: json.direction_probabilities, high_risk: json.high_risk_probability };
    record.risk_flags = json.high_risk_probability >= 0.5 ? ["high_risk"] : [];
    record.evidence_references = cited;
    record.agents_used = agentsUsed;
    record.evidence_context = hashInput;      // stored separately by the runner for evidence evaluation
  } catch (error) {
    record.error = `${error.name || "Error"}: ${error.message}`;
  } finally {
    if (record.latency_ms == null) record.latency_ms = Date.now() - started;
  }
  return record;
}

function anonymizeIf(payload, ctx, c) {
  if (!ctx.anonymize) return payload;
  return anonymize(payload, [c.ticker, ctx.benchmark].filter(Boolean), ctx.names || []);
}

module.exports = { SYSTEMS, runSystem, anonymize, bundlePayload, volatilityReference };
