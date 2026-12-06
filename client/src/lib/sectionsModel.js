// View models for the calculated sections (03-08, 11). Everything shown is a value the server
// returned; the only arithmetic here is chart geometry (positions on a canvas) and comparing a
// value with the server's own band thresholds. No analytical result is calculated in the browser.
import {
  fmt, fmtSigned, fmtPercent, fmtFraction, fmtInt, fmtDate, toNumber, DP, DASH, sentenceCase,
} from "./format.js";
import { byId, humanise } from "./agentsModel.js";
import { scrub } from "./safeError.js";

const n = toNumber;
const pick = (o, keys) => { for (const k of keys) if (o?.[k] !== undefined && o[k] !== null) return o[k]; return null; };

/* ---------- 03 underlying ---------- */

export function historyRows(stock) {
  const c = stock?.history ?? stock?.prices ?? stock?.data ?? stock?.results ?? [];
  const rows = Array.isArray(c) ? c : Array.isArray(c?.history) ? c.history : [];
  return rows.map((r) => ({
    date: String(pick(r, ["date", "Date", "timestamp"]) ?? "").slice(0, 10),
    open: n(pick(r, ["open", "Open"])), high: n(pick(r, ["high", "High"])), low: n(pick(r, ["low", "Low"])),
    close: n(pick(r, ["close", "Close", "price"])), volume: n(pick(r, ["volume", "Volume"])),
  })).filter((r) => r.date && r.close !== null);
}

export function lastSessions(stock, count = 5) {
  return historyRows(stock).slice(-count).map((r) => ({
    date: fmtDate(r.date), open: fmt(r.open), high: fmt(r.high), low: fmt(r.low), close: fmt(r.close), volume: fmtInt(r.volume),
  }));
}

/** Smallest "nice" step (1, 2, 5 x 10^k) so that `range` fits in about `target` steps. */
export function niceStep(range, target = 5) {
  if (!(range > 0)) return 1;
  const raw = range / target, pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}

export function axis(min, max, target = 5) {
  const step = niceStep(max - min, target);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(Number(v.toFixed(6)));
  return { lo, hi, step, ticks };
}

export const CHART = { w: 760, h: 280, left: 58, right: 664, top: 14, bottom: 240 };

/** Geometry for the closing-price line (last `count` sessions) plus a flat reference at the latest SMA50. */
export function priceChart(stock, sma50, count = 120) {
  const rows = historyRows(stock).slice(-count);
  if (rows.length < 2) return null;
  const closes = rows.map((r) => r.close);
  const ref = n(sma50);
  const ax = axis(Math.min(...closes, ...(ref === null ? [] : [ref])), Math.max(...closes, ...(ref === null ? [] : [ref])));
  const X = (i) => CHART.left + (i / (rows.length - 1)) * (CHART.right - CHART.left);
  const Y = (v) => CHART.bottom - ((v - ax.lo) / (ax.hi - ax.lo)) * (CHART.bottom - CHART.top);
  const months = [];
  let prev = "";
  rows.forEach((r, i) => {
    const m = r.date.slice(0, 7);
    if (m !== prev) { if (prev) months.push({ x: X(i), label: fmtDate(`${m}-01`).split(" ")[1] }); prev = m; }
  });
  const last = closes[closes.length - 1];
  return {
    points: rows.map((r, i) => `${X(i).toFixed(1)},${Y(r.close).toFixed(1)}`).join(" "),
    yTicks: ax.ticks.map((v) => ({ y: Y(v), label: fmt(v, 0) })),
    months, closeY: Y(last), closeLabel: fmt(last),
    smaY: ref === null ? null : Y(ref), smaLabel: ref === null ? null : fmt(ref), sessions: rows.length,
    from: fmtDate(rows[0].date), to: fmtDate(rows[rows.length - 1].date),
  };
}

export function underlyingStats(trend, price) {
  return {
    close: fmt(price), sma50: fmt(trend?.sma50), rsi: fmt(trend?.rsi, DP.rsi),
    macd: fmt(trend?.macd, DP.macd), signal: fmt(pick(trend, ["macdSignal", "macdSignalLine"]), DP.macd),
    hist: fmt(pick(trend, ["macdHistogram", "histogram"]), DP.macd), date: fmtDate(trend?.lastBarDate),
  };
}

/* ---------- 04 technical detail ---------- */

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function technicalDetail(trend, price) {
  const b = trend?.bollinger || {}, sr = trend?.supportResistance || {};
  const pb = n(b.percentB);
  const support = n(sr.support), resistance = n(sr.resistance), p = n(price);
  const pos = support !== null && resistance !== null && p !== null && resistance > support
    ? clamp01((p - support) / (resistance - support)) : null;
  return {
    bollinger: { pos: pb === null ? null : clamp01(pb), pct: fmt(pb, 2), lower: fmt(b.lower), upper: fmt(b.upper) },
    range: {
      pos, support: fmt(support), resistance: fmt(resistance), close: fmt(p),
      note: n(sr.distanceToSupportPct) === null || n(sr.distanceToResistancePct) === null ? null
        : `Support is ${fmtPercent(sr.distanceToSupportPct)} below the close; resistance is ${fmtPercent(sr.distanceToResistancePct)} above.`,
    },
    volumeRatio: fmt(trend?.volume?.ratio, 2),
    roc5: n(trend?.momentum?.roc5) === null ? null : fmtSigned(trend.momentum.roc5 * 100, DP.percent),
    roc10: n(trend?.momentum?.roc10) === null ? null : fmtSigned(trend.momentum.roc10 * 100, DP.percent),
  };
}

/* ---------- 05 options ---------- */

export function greeksTable(options) {
  const c = options?.call || {}, p = options?.put || {};
  const row = (label, key, dp, alt = []) => ({ label, call: fmt(pick(c, [key, ...alt]), dp), put: fmt(pick(p, [key, ...alt]), dp) });
  return [
    row("Price (\u20B9)", "price", DP.price),
    row("Delta", "delta", DP.delta),
    row("Gamma", "gamma", DP.gamma),
    row("Vega, per 1.00 volatility", "vega", DP.greek),
    row("Vega, per volatility point", "vega_per_vol_point", DP.greek),
    row("Theta, per day (\u20B9)", "theta_per_day", DP.greek),
    row("Rho, per 1 pt rate", "rho_per_rate_point", DP.greek),
  ];
}

function moneyness(spot, strike) {
  if (spot === null || strike === null) return null;
  const call = spot > strike ? "in the money" : spot < strike ? "out of the money" : "at the money";
  const put = spot < strike ? "in the money" : spot > strike ? "out of the money" : "at the money";
  return { call, put };
}

export function optionInputs(options, { strike, days, ratePercent }) {
  const a = options?.assumptions || {};
  const spot = n(options?.inputs?.spot);
  const vol = n(a.volatility);
  const src = a.volatility_source ? String(a.volatility_source) : null;
  const mo = moneyness(spot, n(options?.inputs?.strike ?? strike));
  return {
    rows: [
      { k: "Spot (latest close)", v: fmt(spot), unit: "\u20B9" },
      { k: "Strike", v: fmt(options?.inputs?.strike ?? strike), unit: "\u20B9" },
      { k: "Days to expiry", v: fmtInt(a.days_to_expiry ?? days) },
      { k: "Volatility used", v: vol === null ? DASH : fmtFraction(vol), note: src ? sentenceCase(src.replace(/^annuali[sz]ed /, "annualised ")) : "Source not reported" },
      { k: "Risk-free rate", v: fmtPercent(ratePercent), note: "Assumption, not market data" },
    ],
    moneyness: mo && [`Call: ${mo.call}`, `Put: ${mo.put}`],
  };
}

/* ---------- 06 scenarios ---------- */

export function scenarioRows(options) {
  return (Array.isArray(options?.scenarios) ? options.scenarios : []).map((s) => {
    const ch = n(pick(s, ["stock_change_percent", "change_percent", "changePercent"]));
    return {
      shock: ch === null ? DASH : `${fmtSigned(ch, 0)}%`, isBase: ch === 0,
      spot: fmt(pick(s, ["scenario_spot", "scenarioSpot", "spot"])),
      call: fmt(pick(s.call, ["price", "optionPrice"])), put: fmt(pick(s.put, ["price", "optionPrice"])),
    };
  });
}

function pnlCell(pnl, pct) {
  const v = n(pnl);
  if (v === null) return null;
  return { text: `${fmtSigned(v, 2)} \u20B9 (${fmtSigned(pct, 0)}%)`, up: v >= 0 };
}

export function pnlSummary(riskAgent) {
  const m = riskAgent?.metrics;
  if (!m) return null;
  const dn = n(m.largestDownMovePct), up = n(m.largestUpMovePct);
  return {
    downLabel: `${fmtSigned(dn, 0)}% move`, upLabel: `${fmtSigned(up, 0)}% move`,
    call: { prem: fmt(m.entryCallPremium), down: pnlCell(m.callPnlDown, m.callPnlDownPct), up: pnlCell(m.callPnlUp, m.callPnlUpPct) },
    put: { prem: fmt(m.entryPutPremium), down: pnlCell(m.putPnlDown, m.putPnlDownPct), up: pnlCell(m.putPnlUp, m.putPnlUpPct) },
    stats: [
      { label: "Call breakeven", value: fmt(m.callBreakeven), note: `${fmtSigned(m.callBreakevenMovePct)}% from spot` },
      { label: "Put breakeven", value: fmt(m.putBreakeven), note: `${fmtSigned(m.putBreakevenMovePct)}% from spot` },
      { label: "Maximum loss, call", value: fmt(m.entryCallPremium), note: "The premium paid" },
      { label: "Maximum loss, put", value: fmt(m.entryPutPremium), note: "The premium paid" },
    ],
  };
}

export const PAYOFF = { w: 640, h: 330, left: 62, right: 600, top: 40, bottom: 270 };

/** Payoff at expiry per share, premium included, as vertices of straight lines (kink at the strike). */
export function payoffChart(options, spot) {
  const K = n(options?.inputs?.strike), pc = n(options?.call?.price), pp = n(options?.put?.price), S = n(spot ?? options?.inputs?.spot);
  if (K === null || pc === null || pp === null || S === null) return null;
  const xMin = Math.min(S, K) * 0.8, xMax = Math.max(S, K) * 1.2;
  const callEnd = Math.max(xMax - K, 0) - pc, putStart = Math.max(K - xMin, 0) - pp;
  const ax = axis(Math.min(-pc, -pp), Math.max(callEnd, putStart), 5);
  const xa = axis(xMin, xMax, 5);
  const X = (v) => PAYOFF.left + ((v - xa.lo) / (xa.hi - xa.lo)) * (PAYOFF.right - PAYOFF.left);
  const Y = (v) => PAYOFF.bottom - ((v - ax.lo) / (ax.hi - ax.lo)) * (PAYOFF.bottom - PAYOFF.top);
  const pt = (x, y) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`;
  return {
    call: [pt(xa.lo, -pc), pt(K, -pc), pt(xa.hi, Math.max(xa.hi - K, 0) - pc)].join(" "),
    put: [pt(xa.lo, Math.max(K - xa.lo, 0) - pp), pt(K, -pp), pt(xa.hi, -pp)].join(" "),
    callBE: { x: X(K + pc), y: Y(0) }, putBE: { x: X(K - pp), y: Y(0) },
    spotX: X(S), spotLabel: fmt(S), zeroY: Y(0),
    yTicks: ax.ticks.map((v) => ({ y: Y(v), label: v === 0 ? "0" : fmtSigned(v, 0) })),
    xTicks: xa.ticks.map((v) => ({ x: X(v), label: fmt(v, 0) })),
  };
}

/* ---------- 07 market risk ---------- */

export function marketRisk(agent, stockLabel) {
  const m = agent?.metrics;
  if (!m || n(m.beta) === null) return null;
  const maxVol = Math.max(n(m.stockVolatility) ?? 0, n(m.benchmarkVolatility) ?? 0) || 1;
  const dir = m.direction20d;
  return {
    beta: fmt(m.beta), corr: fmt(m.correlation), sessions: fmtInt(m.windowSessions), volRatio: fmt(m.volatilityRatio),
    vols: [
      { name: m.ticker || agent.ticker || "Stock", value: fmtFraction(m.stockVolatility), w: (n(m.stockVolatility) ?? 0) / maxVol, bench: false },
      { name: m.benchmark || "Benchmark", value: fmtFraction(m.benchmarkVolatility), w: (n(m.benchmarkVolatility) ?? 0) / maxVol, bench: true },
    ],
    rel20: n(m.relative20d) === null ? DASH : fmtSigned(m.relative20d * 100), rel60: n(m.relative60d) === null ? DASH : fmtSigned(m.relative60d * 100),
    direction: dir === "agree" ? "agree" : dir === "disagree" ? "disagree" : null,
    sentence: `Stock outlook is ${stockLabel || "not available"}. Benchmark outlook is ${m.benchmarkOutlookLabel || "not available"}.`,
    returns: n(m.stockReturn20d) === null || n(m.benchmarkReturn20d) === null ? null
      : `Over 20 sessions the stock returned ${fmtSigned(m.stockReturn20d * 100)}% and the benchmark ${fmtSigned(m.benchmarkReturn20d * 100)}%.`,
  };
}

/* ---------- 08 fundamentals ---------- */

const BANDS = ["Low", "Moderate", "High"];
const R = (rules, k, d) => rules?.[k] ?? d;

/** Band of one value against the server's own generic thresholds (agent.rules). */
export function fundamentalRows(agent) {
  const m = agent?.metrics;
  if (!m) return null;
  const rules = agent.rules || {};
  const tri = (v, lo, hi) => (v < lo ? 0 : v > hi ? 2 : 1);              // server band()
  const sizeOf = (v, weak, strong) => (v < weak ? 0 : v >= strong ? 2 : 1); // server strength()
  const rows = [];
  const add = (label, key, kind, bandIdx) => {
    const v = n(m[key]);
    if (v === null) return;
    const shown = kind === "x" ? { v: fmt(v, 1), unit: "\u00D7" } : kind === "%" ? { v: fmt(v * 100, 1), unit: "%" } : { v: fmt(v, 2), unit: "\u00D7" };
    rows.push({ key, label, ...shown, band: bandIdx(v) });
  };
  const pe = R(rules, "pe", { low: 15, high: 30 }), pb = R(rules, "pb", { low: 1.5, high: 4 });
  const roe = R(rules, "roe", { weak: 0.08, strong: 0.15 }), roce = R(rules, "roce", { weak: 0.08, strong: 0.15 });
  const de = R(rules, "debtToEquity", { low: 0.5, high: 1.5 }), nm = R(rules, "netMargin", { weak: 0.05, strong: 0.15 });
  const g = R(rules, "growth", { weak: 0, strong: 0.1 });
  add("P/E", "pe", "x", (v) => tri(v, pe.low, pe.high));
  add("P/B", "pb", "x", (v) => tri(v, pb.low, pb.high));
  add("Return on equity", "roe", "%", (v) => sizeOf(v, roe.weak, roe.strong));
  add("Return on capital employed", "roce", "%", (v) => sizeOf(v, roce.weak, roce.strong));
  add("Debt to equity", "debtToEquity", "d", (v) => tri(v, de.low, de.high));
  add("Net margin", "netMargin", "%", (v) => sizeOf(v, nm.weak, nm.strong));
  add("Revenue growth", "revenueGrowth", "%", (v) => sizeOf(v, g.weak, g.strong));
  add("Earnings growth", "earningsGrowth", "%", (v) => sizeOf(v, g.weak, g.strong));
  const trend = { rising: "Improving", falling: "Declining", flat: "Stable" }[String(m.fcfTrend || "").toLowerCase()] || null;
  return { rows: rows.map((r) => ({ ...r, bands: BANDS.map((b, i) => ({ name: b, on: i === r.band })) })), fcf: trend };
}

/* ---------- 11 conflicts and synthesis ---------- */

const NAME = { technical: "technical", marketRisk: "marketRisk", options: "options", riskScenario: "riskScenario", fundamental: "fundamental", news: "news" };

export function conflictsView(agentResults) {
  const list = (agentResults?.conflicts || []).map((c) => ({
    id: c.id, severity: c.severity, agents: (c.agents || []).map((a) => NAME[a] || a), text: scrub(c.description),
  }));
  const syn = byId(agentResults).get("synthesis")?.metrics || {};
  return {
    list,
    counts: [
      { label: "Bullish signals", value: n(syn.bullishSignals) },
      { label: "Bearish signals", value: n(syn.bearishSignals) },
      { label: "Risk signals", value: n(syn.riskSignals) },
    ].map((c) => ({ ...c, text: c.value === null ? DASH : fmtInt(c.value) })),
  };
}

export { humanise };

/** Latest close from /api/stock (lastClose, else the last history row), else the trend's price. */
export function latestPrice(stock, trend) {
  const direct = n(pick(stock, ["currentPrice", "current_price", "price", "latestPrice", "latest_price", "lastClose"]));
  if (direct !== null) return direct;
  const rows = historyRows(stock);
  return rows.length ? rows[rows.length - 1].close : n(pick(trend, ["price", "currentPrice", "close"]));
}
