// View model for the Overview. Every figure is a value the server returned; the only arithmetic
// is chart geometry and bar lengths. Nothing here is a calculated result, and nothing is invented:
// a missing field becomes null / "—" and the view shows an honest empty state.
import { fmt, fmtSigned, fmtPercent, fmtInt, fmtDate, toNumber, DASH, DP, sentenceCase } from "./format.js";
import { buildVoteRows, trendNumbers } from "./outlookModel.js";
import { AGENT_ORDER, agentRows, byId } from "./agentsModel.js";
import { historyRows, lastSessions } from "./sectionsModel.js";
import { scrub } from "./safeError.js";

const n = toNumber;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "RELIANCE.NS is Neutral," + "while the market leans Bullish." (null parts when a label is missing). */
export function headline(data) {
  const stock = data?.stockOutlook?.label || null;
  const market = data?.marketOutlook?.label || null;
  const first = stock ? `${data.ticker} is ${stock},` : `${data?.ticker ?? ""} outlook is not available.`;
  let second = null;
  if (market) {
    const lean = market === "Neutral" ? "is Neutral" : `leans ${market}`;
    second = stock && stock === market ? `and the market ${lean} too.` : `${stock ? "while" : "but"} the market ${lean}.`;
  }
  return { first, second };
}

/** Day-of-month, weekday and month of the last session, from the date the server returned. */
export function dateBadge(lastBarDate) {
  const m = typeof lastBarDate === "string" ? lastBarDate.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  if (!m) return null;
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return { day: m[3], weekday: WEEKDAYS[dt.getUTCDay()].slice(0, 3), month: MONTH_NAMES[dt.getUTCMonth()] };
}

const VOTE_DOT = { bullish: "bull", bearish: "bear", neutral: "neu" };

/** The three chips around the orb: "Price vs SMA50 · Bullish", "RSI 54.1 · Neutral", "MACD −7.59 · Bearish". */
export function orbChips(outlook, trend, price) {
  const t = trendNumbers(trend, price);
  const rows = buildVoteRows(outlook, trend, { price, withPrices: false });
  const hist = t.hist ?? (t.macd !== null && t.signal !== null ? t.macd - t.signal : null);
  const lead = [rows[0].short, `RSI${t.rsi === null ? "" : ` ${fmt(t.rsi, DP.rsi)}`}`, `MACD${hist === null ? "" : ` ${fmtSigned(hist, DP.macd)}`}`];
  return rows.map((r, i) => ({ key: r.name, text: `${lead[i]} · ${r.label}`, tone: VOTE_DOT[r.vote] || "none" }));
}

export function orb(outlook) {
  const score = Number.isFinite(outlook?.score) ? outlook.score : null;
  return { score, scoreText: score === null ? DASH : fmt(score, 0), label: outlook?.label || null, fill: score === null ? 0 : Math.min(100, Math.max(0, score)) };
}

export function marketCard(data) {
  const o = orb(data?.marketOutlook);
  const rows = buildVoteRows(data?.marketOutlook, data?.marketTrend, { withPrices: false });
  const cast = rows.filter((r) => r.vote);
  return {
    ...o, ticker: data?.marketTicker,
    note: cast.length ? `Heuristic, not a probability. ${rows.map((r) => `${r.short} ${r.vote || "not available"}`).join(", ")}.` : "Heuristic, not a probability. No votes were available for the benchmark.",
  };
}

/* ---------- price card ---------- */

export const SPARK = { w: 660, h: 250, left: 20, right: 600, top: 44, bottom: 226 };

/** Line geometry for the last 120 closes plus a flat dashed reference at the latest SMA50. */
export function sparkChart(stock, sma50, count = 120) {
  const rows = historyRows(stock).slice(-count);
  if (rows.length < 2) return null;
  const closes = rows.map((r) => r.close);
  const ref = n(sma50);
  const all = ref === null ? closes : [...closes, ref];
  const lo = Math.min(...all), hi = Math.max(...all);
  const span = hi - lo || 1;
  const X = (i) => SPARK.left + (i / (rows.length - 1)) * (SPARK.right - SPARK.left);
  const Y = (v) => SPARK.bottom - ((v - lo) / span) * (SPARK.bottom - SPARK.top);
  const last = closes[closes.length - 1];
  return {
    points: closes.map((c, i) => `${X(i).toFixed(1)},${Y(c).toFixed(1)}`).join(" "),
    endX: X(rows.length - 1), endY: Y(last), label: fmt(last),
    smaY: ref === null ? null : Y(ref),
    grid: [0.25, 0.55, 0.85].map((f) => SPARK.top + f * (SPARK.bottom - SPARK.top)),
    sessions: rows.length, from: fmtDate(rows[0].date), to: fmtDate(rows[rows.length - 1].date),
  };
}

export function priceCard(data) {
  const t = trendNumbers(data.trend, data.stockPrice);
  const hist = t.hist ?? (t.macd !== null && t.signal !== null ? t.macd - t.signal : null);
  let rel = null;
  if (t.price !== null && t.sma50) {
    const pct = Math.abs((t.price - t.sma50) / t.sma50) * 100;
    rel = t.price === t.sma50 ? "level with SMA50" : `${fmtPercent(pct)} ${t.price > t.sma50 ? "above" : "below"} SMA50`;
  }
  return {
    close: fmt(t.price), rel, date: fmtDate(data.trend?.lastBarDate),
    chart: sparkChart(data.stock, t.sma50),
    tiles: [
      { label: "SMA (50)", value: fmt(t.sma50) },
      { label: "RSI (14)", value: fmt(t.rsi, DP.rsi) },
      { label: "MACD", value: fmt(t.macd, DP.macd) },
      { label: "Histogram", value: fmt(hist, DP.macd), neg: hist !== null && hist < 0 },
    ],
  };
}

/* ---------- agents ---------- */

/** The "Agent check" card: agents that ran, conflicts and the synthesis signal counts (all from the server). */
export function agentCheck(agentResults) {
  if (!agentResults) return null;
  const all = byId(agentResults);
  const ran = AGENT_ORDER.filter(({ id }) => all.has(id) && all.get(id).status !== "failed").length;
  const m = all.get("synthesis")?.metrics || {};
  const counts = [
    { key: "bull", label: "Bullish", value: n(m.bullishSignals) },
    { key: "bear", label: "Bearish", value: n(m.bearishSignals) },
    { key: "risk", label: "Risk", value: n(m.riskSignals) },
  ];
  const max = Math.max(1, ...counts.map((c) => c.value ?? 0));
  return {
    ran, total: AGENT_ORDER.length,
    conflicts: Array.isArray(agentResults.conflicts) ? agentResults.conflicts.length : n(m.conflicts),
    counts: counts.map((c) => ({ ...c, text: c.value === null ? DASH : fmtInt(c.value), pct: c.value === null ? 0 : (c.value / max) * 100 })),
  };
}

const SUB = {
  technical: "Trend and momentum", options: "Black-Scholes, Greeks", riskScenario: "Shocks, breakevens",
  marketRisk: "Beta, volatility", fundamental: "Ratios, growth", news: "Headlines and events",
};

export function agentList(agentResults) {
  const rows = agentResults ? agentRows(agentResults) : [];
  const items = rows.map((r) => ({ id: r.id, title: r.title, sub: SUB[r.id], status: r.status.text, tone: r.status.tone }));
  const done = items.filter((i) => i.tone === "ok").length;
  return { items, done, total: AGENT_ORDER.length };
}

/* ---------- call price by shock ---------- */

export function shockBars(options, strike) {
  const rows = (Array.isArray(options?.scenarios) ? options.scenarios : [])
    .map((s) => ({ change: n(s.stock_change_percent ?? s.change_percent), price: n(s.call?.price ?? s.call?.optionPrice) }))
    .filter((r) => r.change !== null && r.price !== null)
    .sort((a, b) => a.change - b.change);
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.price), 1e-9);
  const base = rows.find((r) => r.change === 0) || null;
  return {
    baseText: base ? fmt(base.price) : DASH,
    strike: fmt(options?.inputs?.strike ?? strike, 0),
    bars: rows.map((r) => ({
      label: `${fmtSigned(r.change, 0)}%`, value: fmt(r.price), isBase: r.change === 0,
      pct: Math.max(6, Math.round((r.price / max) * 86)),
    })),
  };
}

/* ---------- notes and warnings ---------- */

const PROVENANCE = [
  { title: "Latest close, not a live quote", text: "Prices come from the last session." },
  { title: "Theoretical option values", text: "Black-Scholes, not market premiums." },
];

/** Provenance notes first (always shown), then the AI state, then each distinct agent warning. */
export function notes(agentResults, { aiMode } = {}) {
  const out = [...PROVENANCE];
  if (aiMode === "fallback") out.push({ title: "AI summary not available", text: "The summary falls back to rules." });
  const seen = new Set();
  for (const a of agentResults?.agents || []) {
    if (a.agentName === "synthesis") continue;
    for (const w of a.warnings || []) {
      const t = scrub(String(w));
      const k = t.toLowerCase();
      if (!t || seen.has(k)) continue;
      seen.add(k);
      out.push({ title: t, text: `${sentenceCase(a.agentName.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase())} agent` });
    }
  }
  return { shown: out.slice(0, 6), more: Math.max(0, out.length - 6) };
}

export function sessionRows(stock) {
  return lastSessions(stock).reverse();
}
