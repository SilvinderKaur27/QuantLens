// One number style for the whole UI: Indian digit grouping (1,50,39,200), a true minus
// sign (U+2212), fixed decimals per kind of figure, "—" for a missing value. Nothing here
// calculates a result; it only formats values the server already computed.

export const MINUS = "\u2212";
export const DASH = "\u2014";

/** Decimal places per kind of figure. Change here and every screen follows. */
export const DP = {
  price: 2, ratio: 2, index: 1, percent: 1, points: 1,
  delta: 3, gamma: 4, greek: 2, macd: 2, rsi: 1, int: 0, score: 3, brier: 4,
};

export function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "string" ? Number(value.replace(/,/g, "").trim()) : Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatFixed(abs, dp) {
  return abs.toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

/** 1341.6 -> "1,341.60"; -0.04 -> "−0.04"; null -> "—". A value that rounds to zero shows no sign. */
export function fmt(value, dp = DP.price) {
  const n = toNumber(value);
  if (n === null) return DASH;
  const text = formatFixed(Math.abs(n), dp);
  const isZero = Number(text.replace(/,/g, "")) === 0;
  return n < 0 && !isZero ? MINUS + text : text;
}

/** Always show a sign: 1.8 -> "+1.8", -3.1 -> "−3.1", 0 -> "0.0". */
export function fmtSigned(value, dp = DP.points) {
  const n = toNumber(value);
  if (n === null) return DASH;
  const text = fmt(n, dp);
  return n > 0 && Number(text.replace(/,/g, "")) !== 0 ? `+${text}` : text;
}

/** A value already in percent (21.4 -> "21.4%"). */
export function fmtPercent(value, dp = DP.percent) {
  const n = toNumber(value);
  return n === null ? DASH : `${fmt(n, dp)}%`;
}

/** A decimal fraction (0.2503 -> "25.0%"). */
export function fmtFraction(value, dp = DP.percent) {
  const n = toNumber(value);
  return n === null ? DASH : fmtPercent(n * 100, dp);
}

export function fmtSignedPercent(value, dp = DP.percent) {
  const n = toNumber(value);
  return n === null ? DASH : `${fmtSigned(n, dp)}%`;
}

/** Whole number with Indian grouping (volumes, counts). */
export const fmtInt = (value) => fmt(value, DP.int);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-04", "2026-12-04T10:00:00Z" or a Date -> "4 Dec 2026". Unparseable -> "—". */
export function fmtDate(value) {
  if (value === null || value === undefined || value === "") return DASH;
  const m = typeof value === "string" ? value.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  let y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return DASH;
    y = dt.getUTCFullYear(); mo = dt.getUTCMonth() + 1; d = dt.getUTCDate();
  }
  if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return DASH;
  return `${d} ${MONTHS[mo - 1]} ${y}`;
}

/** Text typed into a number box ("1,350", " 5.0 ") -> number, or null if it is not a number. */
export const parseInput = toNumber;

export function sentenceCase(text) {
  const s = String(text ?? "");
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export const EXAMPLES = ["TCS.NS", "INFY.NS", "HDFCBANK.NS", "ITC.NS", "SBIN.NS"];

/** Decimal the API will receive for a typed percent, e.g. "5.0" -> "0.05". Display only. */
export function sentAs(ratePercent) {
  const n = toNumber(ratePercent);
  return n === null ? null : String(Number((n / 100).toFixed(6)));
}

/** "Strike 1,400 · 30 days · Rate 5.00%" from what is typed now. Display only. */
export function assumptionSummary(values) {
  const strike = parseInput(values.strike), days = parseInput(values.days), rate = parseInput(values.rate);
  const s = strike === null ? DASH : fmt(strike, Number.isInteger(strike) ? 0 : 2);
  const d = days === null ? DASH : `${fmtInt(days)} ${days === 1 ? "day" : "days"}`;
  const r = rate === null ? DASH : `${fmt(rate, 2)}%`;
  return `Strike ${s} · ${d} · Rate ${r}`;
}
