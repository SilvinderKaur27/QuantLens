const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const config = require("./config");
const { createAnalyticsClient } = require("./lib/analytics");
const { createLLM } = require("./lib/llm");
const { createReportStore } = require("./lib/reportStore");
const { runAnalysis } = require("./orchestrator/runAnalysis");
const { runSynthesisAgent } = require("./agents/synthesisAgent");
const { buildReport, toExplanation } = require("./orchestrator/report");
const { createWatchlist } = require("./lib/watchlist");
const results = require("./lib/results");

const TICKER_RE = /^[A-Z0-9.^=-]{1,30}$/;

/** Validate and normalise the numeric analysis inputs shared by the report-style routes. */
function parseAnalysisInput(body = {}) {
  const ticker = typeof body.ticker === "string" ? body.ticker.trim().toUpperCase() : "";
  if (!ticker) return { error: "A stock ticker is required." };
  if (!TICKER_RE.test(ticker)) return { error: "Invalid ticker format." };
  for (const name of ["strike", "days", "rate"]) {
    const v = body[name];
    if (v === undefined || v === null || v === "" || !Number.isFinite(Number(v))) return { error: `A valid numeric ${name} is required.` };
  }
  if (Number(body.strike) <= 0 || Number(body.days) <= 0) return { error: "Strike and days must be positive numbers." };
  const input = { ticker, strike: Number(body.strike), days: Number(body.days), rate: Number(body.rate) };
  for (const name of ["volatility", "dividendYield", "quantity"]) {
    if (body[name] !== undefined && body[name] !== null && body[name] !== "") {
      if (!Number.isFinite(Number(body[name]))) return { error: `${name} must be a valid number.` };
      input[name] = Number(body[name]);
    }
  }
  if (input.volatility !== undefined && input.volatility <= 0) return { error: "volatility must be positive." };
  if (typeof body.marketTicker === "string" && body.marketTicker.trim()) {
    const m = body.marketTicker.trim().toUpperCase();
    if (!TICKER_RE.test(m)) return { error: "Invalid market ticker format." };
    input.marketTicker = m;
  }
  if (typeof body.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.asOf)) input.asOf = body.asOf;
  if (body.includeNews === false) input.includeNews = false;
  return { input };
}

function createApp(overrides = {}) {
  const analytics = overrides.analytics || createAnalyticsClient();
  const llm = overrides.llm || createLLM();
  const store = overrides.store || createReportStore();
  const watchlist = overrides.watchlist || createWatchlist();
  const resultsDir = overrides.resultsDir || config.resultsDir;
  const services = { analytics, llm };
  const cache = new Map();           // short TTL report cache: agents/run -> explain reuse
  const app = express();
  app.use(cors({ origin: config.clientOrigins }));
  app.use(express.json({ limit: "100kb" }));

  const cacheKey = (input) => crypto.createHash("sha1").update(JSON.stringify(input)).digest("hex");
  async function getReport(input, { fresh = false } = {}) {
    const key = cacheKey(input);
    const hit = cache.get(key);
    if (!fresh && hit && Date.now() - hit.t < config.reportCacheTtlMs) return hit.report;
    const include = input.includeNews === false ? { news: false } : {};
    const report = await buildReport(input, services, { include });
    try { store.save(report); } catch (e) { report.warnings = [`Report could not be persisted: ${e.message}`]; }
    cache.set(key, { t: Date.now(), report });
    if (cache.size > 50) cache.delete(cache.keys().next().value);
    return report;
  }

  /** Fail fast with a clean 4xx for an unknown ticker or too little price history (before any agent or LLM call). */
  async function precheckTicker(input) {
    try {
      await analytics.trend(input.ticker, { asOf: input.asOf });
      return null;
    } catch (e) {
      if (e && e.status >= 400 && e.status < 500) return { status: e.status === 404 ? 404 : 400, error: e.message };
      return null; // service trouble: let the report degrade per agent instead
    }
  }

  // Proxy a Flask GET, preserving its status/body shape.
  const proxy = (fn) => async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (error) {
      if (error.status && error.status < 500) return res.status(error.status).json(error.body || { error: error.message });
      if (error.status === 400 || error.status === 404) return res.status(error.status).json(error.body || { error: error.message });
      console.error("Analytics proxy error:", error.message);
      res.status(error.status === 502 ? 502 : 503).json({ error: error.status === 502 ? error.message : "Analytics service is not running." });
    }
  };
  const tickerParam = (req, res) => {
    const t = req.params.ticker.trim().toUpperCase();
    if (!TICKER_RE.test(t)) { res.status(400).json({ error: "Invalid ticker format." }); return null; }
    return t;
  };
  const guarded = (handler) => (req, res) => { const t = tickerParam(req, res); if (t) return proxy((r) => handler(t, r))(req, res); };

  // ---- health -------------------------------------------------------------
  app.get("/api/health", async (req, res) => {
    let analyticsStatus = { ok: false };
    try { analyticsStatus = { ok: true, ...(await analytics.health()) }; } catch (e) { analyticsStatus = { ok: false, error: e.message }; }
    const llmAvailable = llm.available ? llm.available() : false;
    res.json({
      ok: true, service: "stock-helper-api",
      status: analyticsStatus.ok ? "ok" : "degraded",
      express: { ok: true },
      analytics: analyticsStatus,
      llm: { configured: llmAvailable, model: llm.model },
      time: new Date().toISOString(),
    });
  });
  app.get("/api/analytics-health", async (req, res) => {
    try { res.json(await analytics.health()); }
    catch { res.status(503).json({ error: "Analytics service is not running." }); }
  });

  // ---- proxied quant routes (response shapes unchanged) --------------------
  app.get("/api/stock/:ticker", guarded((t, req) => analytics.prices(t, { range: req.query.range, asOf: req.query.as_of })));
  app.get("/api/trend/:ticker", guarded((t, req) => analytics.trend(t, { asOf: req.query.as_of })));
  app.get("/api/outlook/:ticker", guarded(async (t, req) => results.applyCalibration(await analytics.outlook(t, { asOf: req.query.as_of }), resultsDir)));
  app.get("/api/prices/:ticker", guarded((t, req) => analytics.prices(t, { range: req.query.range, asOf: req.query.as_of })));
  app.get("/api/options-chain/:ticker", guarded((t) => analytics.get("/optionschain", { ticker: t })));
  app.get("/api/fundamentals/:ticker", guarded((t) => analytics.fundamentals(t)));
  app.get("/api/news/:ticker", guarded((t, req) => analytics.news(t, { asOf: req.query.as_of, days: req.query.days, limit: req.query.limit })));
  app.get("/api/market-risk/:ticker", guarded((t, req) => analytics.marketRisk(t, { benchmark: req.query.benchmark, asOf: req.query.as_of })));
  app.get("/api/options/:ticker", (req, res) => {
    const t = tickerParam(req, res);
    if (!t) return;
    const { strike, days, rate, volatility } = req.query;
    if (strike === undefined || days === undefined || rate === undefined)
      return res.status(400).json({ error: "Provide strike, days and rate query parameters. Volatility is optional." });
    const values = { strike, days, rate };
    if (volatility !== undefined) values.volatility = volatility;
    for (const [name, value] of Object.entries(values)) {
      if (typeof value !== "string" || value.trim() === "" || !Number.isFinite(Number(value)))
        return res.status(400).json({ error: `Option inputs must be valid numbers. Error in ${name}.` });
    }
    return proxy(() => analytics.get("/options", { ticker: t, ...values,
      dividend_yield: req.query.dividend_yield, as_of: req.query.as_of, mc: req.query.mc }))(req, res);
  });

  // ---- agents / report ----------------------------------------------------
  app.post("/api/agents/run", async (req, res) => {
    const { input, error } = parseAnalysisInput(req.body || {});
    if (error) return res.status(400).json({ error });
    const bad = await precheckTicker(input);
    if (bad) return res.status(bad.status).json({ error: bad.error });
    try {
      const report = await getReport(input);
      const synthesis = await runSynthesisAgent({ agents: report.agents, conflicts: report.conflicts });
      return res.json({ overallStatus: report.overallStatus, agents: [...report.agents, synthesis],
        conflicts: report.conflicts, reportId: report.reportId });
    } catch (e) {
      console.error("Agent analysis error:", e.message);
      return res.status(500).json({ error: "Unable to run the agent analysis." });
    }
  });

  app.post("/api/report", async (req, res) => {
    const { input, error } = parseAnalysisInput(req.body || {});
    if (error) return res.status(400).json({ error });
    const bad = await precheckTicker(input);
    if (bad) return res.status(bad.status).json({ error: bad.error });
    try {
      return res.json(await getReport(input, { fresh: req.body?.fresh === true }));
    } catch (e) {
      console.error("Report error:", e.message);
      return res.status(500).json({ error: "Unable to build the report." });
    }
  });

  // Numbers are computed server-side from ticker/strike/days/rate only; any other
  // client-supplied numbers (trend, options, analysis, confidenceOutlook) are ignored.
  app.post("/api/explain", async (req, res) => {
    const { input, error } = parseAnalysisInput(req.body || {});
    if (error) return res.status(400).json({ error });
    try {
      const report = await getReport(input);
      return res.json({ ticker: input.ticker, explanation: toExplanation(report), synthesisMode: report.synthesis.mode,
        reportId: report.reportId });
    } catch (e) {
      console.error("AI explanation error:", e.message);
      return res.status(502).json({ error: "Unable to generate an AI explanation." });
    }
  });

  app.post("/api/analyze", async (req, res) => {
    const { input, error } = parseAnalysisInput(req.body || {});
    if (error) return res.status(400).json({ error });
    try {
      const report = await getReport(input);
      const synthesis = await runSynthesisAgent({ agents: report.agents, conflicts: report.conflicts });
      const analysis = { overallStatus: report.overallStatus, agents: [...report.agents, synthesis], conflicts: report.conflicts };
      return res.json({ ticker: input.ticker, analysis, aiStatus: report.synthesis.mode === "llm" ? "completed" : "fallback",
        explanation: toExplanation(report), aiError: report.synthesis.fallbackReason || null, reportId: report.reportId });
    } catch (e) {
      console.error("Complete analysis error:", e.message);
      return res.status(500).json({ error: "Unable to complete financial analysis." });
    }
  });

  // ---- watchlist (JSON file) and research results ------------------------
  app.get("/api/watchlist", (req, res) => res.json({ tickers: watchlist.list() }));
  app.post("/api/watchlist", (req, res) => {
    try { return res.json({ tickers: watchlist.add(req.body?.ticker) }); } catch (e) { return res.status(400).json({ error: e.message }); }
  });
  app.delete("/api/watchlist/:ticker", (req, res) => res.json({ tickers: watchlist.remove(req.params.ticker) }));
  app.get("/api/backtest/summary", (req, res) => res.json(results.backtestSummary(resultsDir)));
  app.get("/api/calibration", (req, res) => res.json(results.calibration(resultsDir)));

  // ---- stored reports -----------------------------------------------------
  app.get("/api/reports", (req, res) => res.json({ reports: store.list() }));
  app.get("/api/reports/:id", (req, res) => {
    const r = store.get(req.params.id);
    return r ? res.json(r) : res.status(404).json({ error: "Report not found." });
  });
  app.get("/api/evidence/:reportId", (req, res) => {
    const r = store.get(req.params.reportId);
    if (!r) return res.status(404).json({ error: "Report not found." });
    return res.json({ reportId: r.reportId, ticker: r.inputs.ticker, evidence: r.evidence, conflicts: r.conflicts,
      synthesisChecks: r.synthesis.checks, mode: r.synthesis.mode });
  });

  app.use((req, res) => res.status(404).json({ error: "Not found." }));
  return app;
}

module.exports = { createApp, parseAnalysisInput, TICKER_RE };
