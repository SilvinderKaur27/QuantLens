#!/usr/bin/env node
// Forward (leak-free) test logger. Run once per trading day after the NSE close (cron or manual):
//   node evaluation/forward_logger.js [--tickers RELIANCE.NS,TCS.NS] [--systems S1,S2,S3,S4-A]
// For each ticker it snapshots the live analytics inputs (so all systems see identical numbers), runs the
// systems BEFORE any outcome exists and saves everything to results/forward/<lastBarDate>/<ticker>.json
// with a timestamp and an input hash. Outcomes are attached later by forward_score.js.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { ROOT } = require("./lib/frozen");
const { snapshotAnalytics } = require("./lib/bundleAnalytics");
const { runSystem } = require("./systems");
const { SYSTEMS } = require("./forward_systems");
const { buildReport } = require("../server/orchestrator/report");

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "evaluation", "config.json"), "utf8"));
const FORWARD_SYSTEMS = ["S1", "S2", "S3", "S3-nf", "S4-A", "S4-B-fwd", "S4-C-fwd"];
const sha = (x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");

function s0Record(outlook, ticker, thresholds) {
  const hv = outlook.indicators?.hv20, thr = thresholds[ticker];
  return { system_id: "S0", prompt_version: null, model_version: "rule-based", error: null, invalid: false,
    prediction: { direction: outlook.outlook.label, high_risk: hv != null && thr != null && hv > thr, predicted_volatility_5d: hv, alignment_score: outlook.outlook.score },
    probabilities: null, risk_flags: [], evidence_references: [], latency_ms: 0, estimated_cost: 0, tokens: null };
}

async function logForward({ tickers, systems = FORWARD_SYSTEMS, liveAnalytics, llm, outRoot, evidenceRoot = null, thresholds, now = () => new Date() }) {
  const written = [];
  const llmOn = !llm.available || llm.available();
  for (const ticker of tickers) {
    const analytics = snapshotAnalytics(liveAnalytics);
    try {
      const outlook = await analytics.outlook(ticker);
      const lastBar = outlook.indicators.lastBarDate;
      const file = path.join(outRoot, lastBar, `${ticker}.json`);
      if (fs.existsSync(file)) { console.log(`skip ${ticker} ${lastBar} (already logged)`); continue; }
      const opts = { strike: Math.round(outlook.indicators.price), days: cfg.options.days, rate: cfg.options.rate, dividendYield: cfg.options.dividendYield };
      const input = { ticker, ...opts, marketTicker: cfg.universe.benchmark };
      const decisionTimestamp = now().toISOString();
      const news = await analytics.news(ticker, { days: 14, limit: 10 }).catch((e) => ({ articles: [], error: e.message }));
      const report = await buildReport(input, { analytics, llm });
      const runs = [{ ...s0Record(outlook, ticker, thresholds), repeat: 0 }];
      const contexts = [];   // what each system was shown, kept for the evidence judge
      for (const sid of systems) {
        if (!SYSTEMS[sid]) continue;
        const rec = await runSystem(sid, { case: { ticker, decision_timestamp: decisionTimestamp, asOf: undefined }, analytics, llm, thresholds,
          options: opts, benchmark: cfg.universe.benchmark, anonymize: false, repeat: 0, news });
        const context = rec.evidence_context; delete rec.evidence_context;
        if (context && rec.prediction) contexts.push({ system_id: sid, reasoning: rec.prediction.reasoning, claim_ids: rec.evidence_references, context });
        runs.push({ ...rec, repeat: 0 });
      }
      // An entry is never rewritten once saved, so do not save a degraded one: rerun the logger instead.
      if (llmOn) {
        const bad = runs.filter((r) => r.error || r.invalid || (r.agents_used || []).some((a) => /^news:(partial|failed)$/.test(a)));
        if (news.error) throw new Error(`news fetch failed, not saved: ${news.error}`);
        if (bad.length) throw new Error(`not saved, incomplete: ${bad.map((r) => `${r.system_id} ${r.error || r.invalid_reason || "news agent incomplete"}`).join("; ")}`);
      }
      const entry = { case_id: `${ticker}|${lastBar}`, ticker, decision_date: lastBar, decision_timestamp: decisionTimestamp,
        input_data_hash: sha({ snapshots: analytics.snapshots(), outlook: outlook.indicators }).slice(0, 32),
        newsArticleIds: (news.articles || []).map((a) => a.id), outcomes: null, report, runs };
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(entry, null, 1));
      if (evidenceRoot) {
        fs.mkdirSync(evidenceRoot, { recursive: true });
        for (const c of contexts) fs.appendFileSync(path.join(evidenceRoot, `${c.system_id}.jsonl`), JSON.stringify({ case_id: entry.case_id, ...c }) + "\n");
      }
      written.push(file);
      console.log(`logged ${ticker} ${lastBar}: ${runs.length} system records`);
    } catch (e) { console.error(`FAILED ${ticker}: ${e.message}`); }
  }
  return written;
}

async function main() {
  const a = process.argv.slice(2), arg = (k) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : null; };
  const { createAnalyticsClient } = require("../server/lib/analytics");
  const { createLLM } = require("../server/lib/llm");
  const thresholds = JSON.parse(fs.readFileSync(path.join(ROOT, "results", "thresholds.json"), "utf8")).hv20Threshold;
  const llm = createLLM({ cacheDir: path.join(ROOT, "results", "llm_cache"), minIntervalMs: cfg.llm.minIntervalMs });
  if (!llm.available()) console.warn("No GEMINI_API_KEY: LLM systems will record errors; S0 and the report (fallback synthesis) still log.");
  await logForward({
    tickers: (arg("tickers") || cfg.universe.tickers.join(",")).split(","),
    systems: arg("systems") ? arg("systems").split(",") : FORWARD_SYSTEMS,
    liveAnalytics: createAnalyticsClient(), llm, outRoot: path.join(ROOT, "results", "forward"), evidenceRoot: path.join(ROOT, "results", "evidence", "forward"), thresholds,
  });
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { logForward, s0Record, FORWARD_SYSTEMS };
