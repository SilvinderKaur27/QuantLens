// Numerical-fidelity check: every number in a narrative must appear in the
// supplied inputs within rounding tolerance. A number written with d decimals
// matches an input value b if round(b, d) == number (also as a percentage:
// round(100*b, d), or after a thousands/decimal-separator-free reading).
const DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/g;
const NUM_RE = /(?<![\w.])[-−+]?\d[\d,]*(?:\.\d+)?(?:\s?%)?/g;

function decimals(token) {
  const m = token.replace(/,/g, "").match(/\.(\d+)/);
  return m ? m[1].length : 0;
}
function parseToken(token) {
  const clean = token.replace(/[,\s%+]/g, "").replace("−", "-");
  return Number(clean);
}
const roundTo = (x, d) => Math.round((x + Number.EPSILON * Math.sign(x)) * 10 ** d) / 10 ** d;

/** All numeric tokens in free text (identifier-embedded digits like SMA50 / RSI14 are skipped). */
function extractNumbers(text) {
  const cleaned = String(text || "").replace(DATE_RE, " ").replace(/\b[A-Za-z]+\d+\b/g, " ");
  const out = [];
  for (const m of cleaned.matchAll(NUM_RE)) {
    const token = m[0];
    const value = parseToken(token);
    if (Number.isFinite(value)) out.push({ token: token.trim(), value, decimals: decimals(token), percent: /%/.test(token) });
  }
  return out;
}

function collectInputNumbers(obj, acc = new Set(), depth = 0) {
  if (depth > 12 || obj === null || obj === undefined) return acc;
  if (typeof obj === "number") { if (Number.isFinite(obj)) acc.add(obj); return acc; }
  if (typeof obj === "string") { for (const n of extractNumbers(obj)) acc.add(n.value); return acc; }
  if (typeof obj === "boolean") return acc;
  if (Array.isArray(obj)) { acc.add(obj.length); obj.forEach((x) => collectInputNumbers(x, acc, depth + 1)); return acc; }
  if (typeof obj === "object") for (const v of Object.values(obj)) collectInputNumbers(v, acc, depth + 1);
  return acc;
}

function matches(n, pool) {
  const candidates = [n.value];
  for (const b of pool) {
    for (const scaled of [b, b * 100, Math.abs(b)]) {
      // very long decimals (e.g. 0.24141125000000002) are copies of a float: compare relatively
      if (n.decimals > 8) { if (Math.abs(scaled - n.value) <= 1e-9 * Math.max(1, Math.abs(scaled))) return true; continue; }
      if (Math.abs(roundTo(scaled, n.decimals) - n.value) < 10 ** -(n.decimals + 6)) return true;
      if (Math.abs(roundTo(scaled, n.decimals) - Math.abs(n.value)) < 10 ** -(n.decimals + 6) && n.value < 0) return true;
    }
  }
  return candidates.length === 0;
}

/** Small integers that structure the narrative (counts of agents/conflicts, 0/1) are always allowed. */
const ALWAYS_OK = new Set([0, 1]);

function checkFidelity(texts, inputs) {
  const list = Array.isArray(texts) ? texts : [texts];
  const pool = [...collectInputNumbers(inputs)];
  const unsupported = [];
  for (const text of list) {
    for (const n of extractNumbers(text)) {
      if (ALWAYS_OK.has(n.value) && n.decimals === 0) continue;
      if (!matches(n, pool)) unsupported.push({ token: n.token, text: String(text).slice(0, 160) });
    }
  }
  return { ok: unsupported.length === 0, unsupported };
}

module.exports = { checkFidelity, extractNumbers, collectInputNumbers };
