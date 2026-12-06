#!/usr/bin/env node
// Resumable, idempotent runner for the LLM systems on the historical cases.
//   node evaluation/run_systems.js --split val --systems S1,S3q,S4-B,S4-C [--limit 20] [--sample 60]
//        [--repeats 3] [--concurrency 2] [--mock]
// Records are appended to results/runs/<split>/<system>.jsonl, keyed by (case_id, system_id, repeat);
// reruns skip finished keys. LLM responses are cached in results/llm_cache by hash of the request.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { verifyFrozen, ROOT, FrozenProtocolError } = require("./lib/frozen");
const { bundleAnalytics } = require("./lib/bundleAnalytics");
const { SYSTEMS, runSystem } = require("./systems");
const { createLLM } = require("../server/lib/llm");

const args = (() => {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); o[k] = (a[i + 1] && !a[i + 1].startsWith("--")) ? a[++i] : true; }
  return o;
})();

const RESULTS = path.join(ROOT, "results");
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "evaluation", "config.json"), "utf8"));

function mulberry32(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Deterministic stratified-by-ticker subsample. */
function subsample(cases, size, seed) {
  const by = {};
  for (const c of [...cases].sort((a, b) => a.case_id.localeCompare(b.case_id))) (by[c.ticker] ||= []).push(c);
  const tickers = Object.keys(by).sort();
  const rnd = mulberry32(seed);
  const base = Math.floor(size / tickers.length);
  let extra = size - base * tickers.length;
  const out = [];
  for (const t of tickers) {
    const arr = by[t].slice();
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    const take = base + (extra-- > 0 ? 1 : 0);
    out.push(...arr.slice(0, take));
  }
  return out.sort((a, b) => a.case_id.localeCompare(b.case_id));
}

function mockLLM() {
  return {
    model: "mock", available: () => true,
    async generateJson(req) {
      const claim = /"id":"([^"]+)"/.exec(req.user);
      return { json: { direction: "Neutral", direction_probabilities: { Bullish: 0.3, Bearish: 0.3, Neutral: 0.4 },
        high_risk_probability: 0.3, predicted_volatility_5d: 0.2, reasoning: "Mock output for plumbing tests.",
        evidence_claim_ids: claim ? [claim[1]] : [] }, meta: { latencyMs: 1, tokens: { input: 1, output: 1 }, estimatedCost: 0, cached: false, model: "mock", promptVersion: req.promptVersion } };
    },
  };
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const item = items[i++]; await fn(item); } }));
}

async function main() {
  const split = args.split;
  if (!["dev", "val", "test"].includes(split)) throw new Error("--split dev|val|test is required");
  if (split === "test") verifyFrozen();              // throws FrozenProtocolError -> exit 2
  const systems = String(args.systems || "S1,S3q,S4-B,S4-C").split(",");
  for (const s of systems) if (!SYSTEMS[s] || SYSTEMS[s].forwardOnly) throw new Error(`${s} cannot run on the historical track (forward-only or unknown)`);
  const repeats = Number(args.repeats || 1);
  const concurrency = Number(args.concurrency || cfg.llm.concurrency);

  let cases = fs.readFileSync(path.join(RESULTS, "cases", `${split}.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  if (args.sample) {
    const sel = subsample(cases, Number(args.sample), cfg.llmTestSubsample.seed);
    fs.mkdirSync(path.join(RESULTS, "subsamples"), { recursive: true });
    fs.writeFileSync(path.join(RESULTS, "subsamples", `${split}_${args.sample}.json`), JSON.stringify({ seed: cfg.llmTestSubsample.seed, size: sel.length, case_ids: sel.map((c) => c.case_id) }, null, 1));
    cases = sel;
  }
  if (args.limit) cases = cases.slice(0, Number(args.limit));
  const thresholds = JSON.parse(fs.readFileSync(path.join(RESULTS, "thresholds.json"), "utf8")).hv20Threshold;
  const llm = args.mock ? mockLLM() : createLLM({ cacheDir: path.join(RESULTS, "llm_cache"), minIntervalMs: cfg.llm.minIntervalMs });
  if (!args.mock && !llm.available()) throw new Error("GEMINI_API_KEY is not set (server/.env). Use --mock for a plumbing run.");

  let lastCall = 0;
  const throttle = async () => { const wait = Math.max(0, lastCall + cfg.llm.minIntervalMs - Date.now()); lastCall = Date.now() + wait; if (wait) await new Promise((r) => setTimeout(r, wait)); };

  for (const systemId of systems) {
    const file = path.join(RESULTS, "runs", split, `${systemId}.jsonl`);
    const evFile = path.join(RESULTS, "evidence", split, `${systemId}.jsonl`);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.mkdirSync(path.dirname(evFile), { recursive: true });
    const done = new Set(fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !r.error).map((r) => `${r.case_id}|${r.repeat}`) : []);
    const todo = [];
    for (const c of cases) for (let r = 0; r < repeats; r++) if (!done.has(`${c.case_id}|${r}`)) todo.push({ c, r });
    console.log(`${split} ${systemId}: ${todo.length} to run (${done.size} already done)`);
    let n = 0, errors = 0;
    await pool(todo, concurrency, async ({ c, r }) => {
      const ctx = { case: { ticker: c.ticker, decision_timestamp: c.decision_timestamp, asOf: c.decision_date }, analytics: bundleAnalytics(c), llm, thresholds,
        options: { strike: c.bundle.options.inputs.strike, days: cfg.options.days, rate: cfg.options.rate, dividendYield: cfg.options.dividendYield },
        benchmark: cfg.universe.benchmark, anonymize: cfg.llm.anonymize, repeat: r,
        names: [path.basename(c.ticker, ".NS"), "NSEI", "Nifty"] };
      const rec = await runSystem(systemId, ctx);
      const context = rec.evidence_context; delete rec.evidence_context;
      const out = { experiment_id: `${systemId}-${split}`, case_id: c.case_id, split, ticker: c.ticker, decision_timestamp: c.decision_timestamp,
        repeat: r, created_at: new Date().toISOString(), ...rec };
      fs.appendFileSync(file, JSON.stringify(out) + "\n");
      if (r === 0 && context && rec.prediction) fs.appendFileSync(evFile, JSON.stringify({ case_id: c.case_id, system_id: systemId, reasoning: rec.prediction.reasoning, claim_ids: rec.evidence_references, context }) + "\n");
      n++; if (rec.error) errors++;
      if (n % 10 === 0 || rec.error) console.log(`  ${n}/${todo.length}${rec.error ? `  ERROR ${c.case_id}: ${rec.error.slice(0, 120)}` : ""}`);
    });
    console.log(`${systemId} done: ${n} run, ${errors} errors -> ${file}`);
  }
}

main().catch((e) => { console.error(e instanceof FrozenProtocolError ? `REFUSED: ${e.message}` : e); process.exit(e instanceof FrozenProtocolError ? 2 : 1); });
