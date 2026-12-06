// View models for the agent, news and summary sections. Every figure comes from the agents'
// own metrics (calculated in Python) and is formatted with the one formatter in format.js.
import {
  fmt, fmtSigned, fmtFraction, fmtPercent, fmtInt, fmtDate, toNumber, sentenceCase, DP, DASH,
} from "./format.js";
import { scrub } from "./safeError.js";

export const AGENT_ORDER = [
  { id: "technical", title: "Technical" },
  { id: "options", title: "Options" },
  { id: "riskScenario", title: "Risk scenario" },
  { id: "marketRisk", title: "Market risk" },
  { id: "fundamental", title: "Fundamental" },
  { id: "news", title: "News" },
];

export const byId = (agentResults) =>
  new Map((agentResults?.agents || []).map((a) => [a.agentName, a]));

const n = (v) => toNumber(v);
const plural = (count, one, many = `${one}s`) => `${fmtInt(count)} ${count === 1 ? one : many}`;

function moneyness(spot, strike) {
  if (spot === null || strike === null) return null;
  return { call: spot > strike ? "in the money" : spot < strike ? "out of the money" : "at the money",
    put: spot < strike ? "in the money" : spot > strike ? "out of the money" : "at the money" };
}

function techLine(m) {
  const price = n(m.currentPrice), sma = n(m.sma50);
  const rel = price !== null && sma ? (() => {
    const pct = Math.abs((price - sma) / sma) * 100;
    return price === sma ? "level with SMA50" : `${fmtPercent(pct)} ${price > sma ? "above" : "below"} SMA50`;
  })() : null;
  const parts = [];
  if (rel) parts.push(`Price is ${rel}`);
  if (n(m.rsi) !== null) parts.push(`RSI is ${fmt(m.rsi, DP.rsi)}`);
  if (n(m.macdHistogram) !== null) parts.push(`MACD histogram is ${fmtSigned(m.macdHistogram, DP.macd)}`);
  return parts.length ? `${parts.join("; ")}.` : null;
}

function scenarioEnds(optionsAgent) {
  const rows = (optionsAgent?.scenarios || []).filter((s) => n(s.stock_change_percent) !== null);
  if (rows.length < 2) return null;
  const sorted = [...rows].sort((a, b) => a.stock_change_percent - b.stock_change_percent);
  return { down: sorted[0], up: sorted[sorted.length - 1] };
}

/** One calm line per agent for the collapsed row. Null if the agent has nothing to say. */
export function agentLine(agent, all) {
  const m = agent?.metrics || {};
  switch (agent?.agentName) {
    case "technical": return techLine(m);
    case "options": {
      const mo = moneyness(n(m.spot), n(m.strike));
      const vol = n(m.volatility) === null ? "" : `; volatility used ${fmtFraction(m.volatility)}`;
      return mo ? `Call ${mo.call}, put ${mo.put}${vol}.` : null;
    }
    case "riskScenario": {
      const c = n(m.callBreakevenMovePct), p = n(m.putBreakevenMovePct);
      return c === null || p === null ? null
        : `Premium is the maximum loss; breakevens ${fmtSigned(c)}% (call) and ${fmtSigned(p)}% (put).`;
    }
    case "marketRisk": {
      const stock = all?.get("technical")?.metrics?.outlookLabel;
      return n(m.beta) === null ? null
        : `Beta ${fmt(m.beta)}${m.benchmarkOutlookLabel && stock ? `; benchmark ${m.benchmarkOutlookLabel} while stock is ${stock}` : ""}.`;
    }
    case "fundamental": {
      const a = agent.assessment;
      return a ? `Valuation ${a.valuation}; profitability ${a.profitability}; leverage ${a.leverage}; growth ${a.growth}.` : null;
    }
    case "news":
      return agent.status === "completed"
        ? `${plural(n(m.articlesRetrieved) ?? 0, "article")} retrieved; ${fmtInt(m.eventsValidated ?? 0)} events validated; ${fmtInt(m.eventsUnsupported ?? 0)} unsupported.`
        : `${plural(n(m.articlesRetrieved) ?? 0, "article")} retrieved. Event checking was skipped.`;
    default: return null;
  }
}

const STATUS = {
  completed: { tone: "ok", text: "Completed" },
  partial: { tone: "warn", text: "Partial" },
  failed: { tone: "fail", text: "Unavailable" },
};

export function agentRows(agentResults) {
  const all = byId(agentResults);
  return AGENT_ORDER.map(({ id, title }) => {
    const a = all.get(id);
    if (!a) return { id, title, status: STATUS.failed, line: "No result was returned for this agent.", findings: [], warnings: [], missing: true };
    const status = STATUS[a.status] || STATUS.failed;
    const findings = (a.findings || []).map(scrub);
    const warnings = (a.warnings || []).map(scrub);
    return {
      id, title, status, findings, warnings,
      line: a.status === "failed" ? "This agent could not run. The other agents are unaffected." : agentLine(a, all) || findings[0] || "No summary was returned.",
      metricNames: Object.keys(a.metrics || {}).map(humanise),
      counts: `${plural(findings.length, "finding")} · ${plural(warnings.length, "warning")}`,
    };
  });
}

export function humanise(key) {
  return String(key).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
}

/* ---- news ---- */

function stripTitle(text, title, source) {
  let s = String(text || "").replace(/\s+/g, " ").trim();
  if (title && s.toLowerCase().startsWith(title.toLowerCase())) s = s.slice(title.length).replace(/^[\s.:|\u2013\u2014-]+/, "");
  if (source && s.toLowerCase().endsWith(source.toLowerCase())) s = s.slice(0, -source.length).trim();
  if (title && s.toLowerCase().startsWith(title.toLowerCase())) s = s.slice(title.length).replace(/^[\s.:|\u2013\u2014-]+/, "");
  return s.replace(/[\s.|-]+$/, "").trim();
}

const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "")) ? String(u) : null);

export function newsView(agent) {
  if (!agent) return null;
  const m = agent.metrics || {};
  const articles = (agent.articles || []).map((a, i) => {
    const snippet = stripTitle(a.excerpt ?? a.text, a.title, a.source);
    return {
      n: i + 1, title: String(a.title || "Untitled article"),
      snippet: snippet && snippet.toLowerCase() !== String(a.title || "").toLowerCase() ? snippet : null,
      source: a.source || null, date: fmtDate(a.published_at), url: safeUrl(a.url),
    };
  });
  const events = (agent.events || []).filter((e) => e.reviewStatus === "auto_verified").map((e) => ({
    title: sentenceCase(String(e.event_type || "event").replace(/_/g, " ")),
    sentiment: e.sentiment || null, evidence: String(e.excerpt || ""), source: e.source || null,
  }));
  return {
    status: agent.status, partial: agent.status !== "completed",
    retrieved: n(m.articlesRetrieved) ?? articles.length,
    validated: n(m.eventsValidated) ?? events.length, unsupported: n(m.eventsUnsupported) ?? 0,
    events, articles, warnings: (agent.warnings || []).map(scrub),
  };
}

/* ---- structured summary ---- */

export function summaryRows(agentResults) {
  const all = byId(agentResults);
  const rows = [];
  const ok = (id) => {
    const a = all.get(id);
    return a && (a.status === "completed" || a.status === "partial") ? a : null;
  };
  const t = ok("technical");
  if (t) {
    const m = t.metrics || {};
    const price = n(m.currentPrice), sma = n(m.sma50);
    const bits = [];
    if (price !== null && sma) bits.push(`Price is ${fmtPercent(Math.abs((price - sma) / sma) * 100)} ${price >= sma ? "above" : "below"} its 50-session average.`);
    const tail = [];
    if (n(m.rsi) !== null) tail.push(`RSI is ${fmt(m.rsi, DP.rsi)}`);
    if (n(m.macdHistogram) !== null) tail.push(`the MACD histogram is ${fmtSigned(m.macdHistogram, DP.macd)}`);
    if (tail.length) bits.push(`${sentenceCase(tail.join(" and "))}.`);
    if (m.outlookLabel) bits.push(`The outlook is ${m.outlookLabel}${n(m.outlookScore) === null ? "" : `, alignment ${fmt(m.outlookScore, 0)}`}.`);
    if (bits.length) rows.push({ key: "trend", title: "Trend and momentum", text: bits.join(" ") });
  }
  const o = ok("options");
  if (o) {
    const m = o.metrics || {};
    const mo = moneyness(n(m.spot), n(m.strike));
    if (mo && n(m.callPrice) !== null && n(m.putPrice) !== null) {
      const vol = n(m.volatility) === null ? "" : ` and ${fmtFraction(m.volatility)} ${m.volatilitySource ? String(m.volatilitySource).replace(/^annuali[sz]ed /, "annualised ") : "volatility"}`;
      rows.push({ key: "options", title: "Options", text:
        `With ${fmtInt(m.daysToExpiry)} days to expiry, a strike of ${fmt(m.strike)}${vol}, Black-Scholes gives a call of ${fmt(m.callPrice)} and a put of ${fmt(m.putPrice)}. The call is ${mo.call}; the put is ${mo.put}.` });
    }
  }
  const r = ok("riskScenario");
  const ends = scenarioEnds(o);
  if (r && ends) {
    const m = r.metrics || {};
    const d = ends.down, u = ends.up;
    const be = n(m.callBreakeven) !== null && n(m.putBreakeven) !== null
      ? ` Breakevens are ${fmt(m.callBreakeven)} (call) and ${fmt(m.putBreakeven)} (put).` : "";
    rows.push({ key: "scenarios", title: "Scenarios", text:
      `A ${fmt(Math.abs(d.stock_change_percent), 0)}% fall moves the call to ${fmt(d.call?.price)} and the put to ${fmt(d.put?.price)}. A ${fmt(Math.abs(u.stock_change_percent), 0)}% rise moves them to ${fmt(u.call?.price)} and ${fmt(u.put?.price)}.${be}` });
  }
  const mr = ok("marketRisk");
  if (mr && n(mr.metrics?.beta) !== null) {
    const m = mr.metrics;
    const stock = t?.metrics?.outlookLabel;
    rows.push({ key: "marketRisk", title: "Market risk", text:
      `Beta is ${fmt(m.beta)} and correlation is ${fmt(m.correlation)} over ${fmtInt(m.windowSessions)} sessions.${m.benchmarkOutlookLabel && stock ? ` The benchmark outlook is ${m.benchmarkOutlookLabel} while the stock is ${stock}.` : ""}` });
  }
  const f = ok("fundamental");
  if (f?.assessment) {
    const a = f.assessment;
    rows.push({ key: "fundamentals", title: "Fundamentals", text:
      `Valuation is ${a.valuation}, profitability ${a.profitability}, leverage ${a.leverage} and growth ${a.growth}. Bands are generic, not sector-adjusted.` });
  }
  const nw = all.get("news");
  if (nw && nw.status !== "failed") {
    const m = nw.metrics || {};
    const a = n(m.articlesRetrieved) ?? 0;
    rows.push({ key: "news", title: "News", text: nw.status === "completed"
      ? `${plural(a, "article")} ${a === 1 ? "was" : "were"} retrieved. ${plural(n(m.eventsValidated) ?? 0, "event")} ${n(m.eventsValidated) === 1 ? "is" : "are"} supported by evidence text; ${fmtInt(m.eventsUnsupported ?? 0)} had no support and ${n(m.eventsUnsupported) === 1 ? "is" : "are"} excluded.`
      : `${plural(a, "article")} ${a === 1 ? "was" : "were"} retrieved. Event checking was skipped, so no events are shown.` });
  }
  return rows;
}

export const FIXED_LIMITATIONS = [
  "Option values are theoretical and use historical volatility.",
  "Prices are the latest close, not a live quote.",
  "The alignment score is a heuristic. It is not a probability and it is not advice.",
];

export function limitations(agentResults, aiOutlookText) {
  const warn = (agentResults?.agents || []).filter((a) => a.agentName !== "synthesis").flatMap((a) => a.warnings || []).map(scrub);
  const seen = new Set();
  const items = [];
  for (const t of [...FIXED_LIMITATIONS, ...warn, ...(aiOutlookText ? [scrub(aiOutlookText)] : [])]) {
    const k = t.toLowerCase();
    if (t && !seen.has(k)) { seen.add(k); items.push(t); }
  }
  return items;
}

/** "pending" while the request is in flight, then "llm" or "fallback" from synthesis.mode. */
export function summaryMode({ loading, failed, explanation }) {
  if (loading) return "pending";
  if (failed) return "fallback";
  return explanation?.mode === "llm" ? "llm" : explanation ? "fallback" : "none";
}

export { DASH };
