// Thin wrapper over every QuantLens HTTP endpoint. Safe to reuse in a redesigned UI.
// All numbers (indicators, outlook scores, option prices, Greeks) come from the
// server; nothing here calculates. See docs/API.md for response shapes.

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

export async function fetchJSON(url, options = {}) {
  const response = await fetch(url, options);
  let body;
  try {
    body = await response.json();
  } catch {
    body = {};
  }
  if (!response.ok) {
    const error = new Error(
      body.error || body.message || `Request failed (${response.status})`
    );
    error.status = response.status; // lets the UI pick a safe message; it never shows `message`
    throw error;
  }
  return body;
}

const enc = encodeURIComponent;
const qs = (params = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
};
const post = (path, body) =>
  fetchJSON(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const get = (path, params) => fetchJSON(`${API_BASE}${path}${qs(params)}`);

export { percentToDecimal } from "./rate.js";

export const api = {
  health: () => get("/api/health"),
  stock: (ticker, params) => get(`/api/stock/${enc(ticker)}`, params),   // {range}
  trend: (ticker) => get(`/api/trend/${enc(ticker)}`),
  outlook: (ticker) => get(`/api/outlook/${enc(ticker)}`),
  options: (ticker, { strike, days, rate, volatility, dividend_yield }) =>
    get(`/api/options/${enc(ticker)}`, { strike, days, rate, volatility, dividend_yield }),
  marketRisk: (ticker, benchmark) => get(`/api/market-risk/${enc(ticker)}`, { benchmark }),
  fundamentals: (ticker) => get(`/api/fundamentals/${enc(ticker)}`),
  news: (ticker, params) => get(`/api/news/${enc(ticker)}`, params),      // {days, limit}
  runAgents: (input) => post("/api/agents/run", input),
  report: (input) => post("/api/report", input),
  explain: (input) => post("/api/explain", input),
  reports: () => get("/api/reports"),
  getReport: (id) => get(`/api/reports/${enc(id)}`),
  evidence: (reportId) => get(`/api/evidence/${enc(reportId)}`),
  prices: (ticker, range) => get(`/api/prices/${enc(ticker)}`, { range }),
  watchlist: () => get("/api/watchlist"),
  addToWatchlist: (ticker) => post("/api/watchlist", { ticker }),
  removeFromWatchlist: (ticker) =>
    fetchJSON(`${API_BASE}/api/watchlist/${enc(ticker)}`, { method: "DELETE" }),
  optionsChain: (ticker) => get(`/api/options-chain/${enc(ticker)}`),
  backtestSummary: () => get("/api/backtest/summary"),
  calibration: () => get("/api/calibration"),
};
