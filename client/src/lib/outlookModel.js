// Builds the three vote rows behind a Confidence Outlook from values the server returned
// (outlook.signals plus the trend numbers). Only describes; the label and score are the
// server's and are never recomputed here.
import { fmt, fmtPercent, fmtSigned, DP, toNumber, sentenceCase } from "./format.js";

export const RSI_BULL = 55;
export const RSI_BEAR = 45;

const ROWS = [
  { name: "price_vs_sma50", title: "Price vs SMA50", short: "Price vs SMA50" },
  { name: "rsi14", title: "RSI (14)", short: "RSI" },
  { name: "macd", title: "MACD histogram", short: "MACD" },
];
const VOTES = ["bullish", "neutral", "bearish"];

function pick(obj, keys) {
  for (const k of keys) if (obj?.[k] !== undefined && obj[k] !== null) return obj[k];
  return null;
}

export function trendNumbers(trend, price) {
  return {
    price: toNumber(price ?? pick(trend, ["price", "currentPrice", "close"])),
    sma50: toNumber(pick(trend, ["sma50", "sma_50", "SMA50"])),
    rsi: toNumber(pick(trend, ["rsi", "rsi14", "RSI"])),
    macd: toNumber(pick(trend, ["macd", "macdLine"])),
    signal: toNumber(pick(trend, ["macdSignal", "macdSignalLine", "signalLine"])),
    hist: toNumber(pick(trend, ["macdHistogram", "histogram"])),
  };
}

function detailFor(name, vote, n, withPrices) {
  if (name === "price_vs_sma50") {
    if (n.price === null || n.sma50 === null || n.sma50 === 0) return "Not available";
    const pct = Math.abs((n.price - n.sma50) / n.sma50) * 100;
    const where = n.price > n.sma50 ? "above" : n.price < n.sma50 ? "below" : "level with SMA50";
    const rel = where === "level with SMA50" ? where : `${fmtPercent(pct)} ${where}`;
    return withPrices ? `${fmt(n.price)} vs ${fmt(n.sma50)} · ${rel}` : rel;
  }
  if (name === "rsi14") {
    if (n.rsi === null) return "Not available";
    const rule = vote === "bullish" ? `bullish at ${RSI_BULL} or above`
      : vote === "bearish" ? `bearish at ${RSI_BEAR} or below`
      : `bullish at ${RSI_BULL} or above, bearish at ${RSI_BEAR} or below`;
    return `${fmt(n.rsi, DP.rsi)} · ${rule}`;
  }
  const h = n.hist ?? (n.macd !== null && n.signal !== null ? n.macd - n.signal : null);
  return h === null ? "Not available" : `${fmtSigned(h, DP.macd)} · sign of the histogram`;
}

/** [{name,title,vote|null,label,detail}] for the three expected votes, in a fixed order. */
export function buildVoteRows(outlook, trend, { price, withPrices = true } = {}) {
  const n = trendNumbers(trend, price);
  const byName = new Map((outlook?.signals || []).map((s) => [s.name, s.vote]));
  return ROWS.map((r) => {
    const raw = byName.get(r.name);
    const vote = VOTES.includes(raw) ? raw : null;
    return {
      name: r.name, title: r.title, short: r.short, vote,
      label: vote ? sentenceCase(vote) : "Not available",
      detail: vote ? detailFor(r.name, vote, n, withPrices) : "Not available",
    };
  });
}

export function missingNames(rows) {
  return rows.filter((r) => !r.vote).map((r) => r.short);
}

/** The calm banner for state 05: names what is missing and how many votes the score rests on. */
export function missingBanner(rows, outlook) {
  const missing = missingNames(rows);
  if (!missing.length) return null;
  const used = rows.length - missing.length;
  const list = missing.length === 1 ? `${missing[0]} could not be computed.`
    : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]} could not be computed.`;
  const tail = outlook?.score === null || outlook?.score === undefined
    ? `Only ${used} of ${rows.length} votes are available, so no score is shown.`
    : `The score rests on ${used} of ${rows.length} votes.`;
  return { lead: list, tail };
}

const PLURAL = { bullish: "bullish", bearish: "bearish", neutral: "neutral" };

/** One plain sentence describing the vote split. Never claims agreement the votes do not show. */
export function voteSummary(rows, outlook) {
  const cast = rows.filter((r) => r.vote);
  const total = rows.length;
  if (cast.length < 2) return `Fewer than two of the ${total} votes could be computed, so no score is shown.`;
  const count = (v) => cast.filter((r) => r.vote === v).length;
  const parts = VOTES.map((v) => [v, count(v)]).filter(([, c]) => c > 0);
  const label = outlook?.label || "Neutral";
  const score = outlook?.score;
  const scoreText = score === null || score === undefined ? "" : `, alignment ${fmt(score, 0)}`;
  if (parts.length === 1) {
    const [v, c] = parts[0];
    const same = `${c} of ${total} votes are ${PLURAL[v]}. The votes agree with each other`;
    return v === "neutral" && label === "Neutral"
      ? `${same}, so alignment is ${fmt(score, 0)} even though the outlook is Neutral.`
      : `${same}${scoreText ? `, so alignment is ${fmt(score, 0)}` : ""}.`;
  }
  const split = parts.map(([v, c]) => `${c} ${PLURAL[v]}`).join(", ").replace(/, ([^,]*)$/, " and $1");
  return `Votes: ${split}. The outlook is ${label}${scoreText}.`;
}

export const SCORE_NOTE = "A heuristic of how closely the three votes agree. Not a probability.";
