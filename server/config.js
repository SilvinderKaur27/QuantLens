// Single place for service URLs, timeouts and model/prompt settings.
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const num = (v, d) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

module.exports = {
  port: num(process.env.PORT, 5000),
  clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",").map((s) => s.trim()).filter(Boolean),
  analyticsUrl: (process.env.PYTHON_URL || "http://127.0.0.1:5001").replace(/\/$/, ""),
  defaultBenchmark: process.env.MARKET_BENCHMARK || "^NSEI",
  timeouts: {
    analyticsMs: num(process.env.ANALYTICS_TIMEOUT_MS, 25000),
    newsMs: num(process.env.NEWS_TIMEOUT_MS, 45000),
    healthMs: 3000,
    llmMs: num(process.env.LLM_TIMEOUT_MS, 15000),
    llmTotalMs: num(process.env.LLM_DEADLINE_MS, 25000),   // total budget for the LLM parts of one report
    llmMaxRetryWaitMs: num(process.env.LLM_MAX_RETRY_WAIT_MS, 5000),
    agentMs: num(process.env.AGENT_TIMEOUT_MS, 90000),
  },
  retry: { retries: num(process.env.RETRIES, 2), baseMs: 400, factor: 2, maxMs: 4000 },
  gemini: {
    model: process.env.GEMINI_MODEL || "gemini-3.1-flash-lite",
    maxOutputTokens: num(process.env.GEMINI_MAX_OUTPUT_TOKENS, 4096),
  },
  dataDir: process.env.DATA_DIR || path.join(__dirname, "..", "data"),
  resultsDir: process.env.RESULTS_DIR || path.join(__dirname, "..", "results"),
  reportCacheTtlMs: num(process.env.REPORT_CACHE_TTL_MS, 60000),
  reportsKept: num(process.env.REPORTS_KEPT, 50),
};
