// Turns any thrown error into one of a few calm, local messages. The raw text of an error
// (server body, stack, provider message) is never returned from here, so it cannot reach
// the page. Callers may log the original error to the console.

export const SAFE = {
  ticker: {
    kind: "ticker",
    title: "We could not find that ticker.",
    body: "Check the spelling and the .NS suffix, then try again.",
    field: "Check the ticker, for example RELIANCE.NS.",
  },
  service: {
    kind: "service",
    title: "The analysis service is not responding.",
    body: "Wait a moment and try again. Nothing was changed.",
  },
  other: {
    kind: "other",
    title: "That analysis could not be completed.",
    body: "Nothing was changed. Try again in a moment.",
  },
};

/** Which input a ticker error refers to is decided by the caller; this only classifies. */
export function classifyError(error) {
  const status = Number(error?.status);
  if (status === 400 || status === 404) return "ticker";
  if (status === 502 || status === 503 || status === 504) return "service";
  if (!Number.isFinite(status) || status === 0) return "service"; // network failure: no response at all
  return "other";
}

export function describeError(error) {
  return SAFE[classifyError(error)];
}

/** Message for a section that failed on its own while the rest of the page is fine. */
export function sectionUnavailable(what) {
  return `${what} is temporarily unavailable. The rest of the page is unaffected.`;
}

// Server-authored warnings and findings are already sanitised on the server. This is a second,
// independent guard: anything that still looks like provider or transport output is replaced
// before it can reach the page.
const RAW_PATTERNS = [
  /RESOURCE_EXHAUSTED/i, /googleapis/i, /generativelanguage/i, /^\s*[{[]\s*"/, /"error"\s*:/,
  /\bTraceback\b/, /\bat\s+\S+\s+\(.*:\d+:\d+\)/, /\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND)\b/,
  /\bTypeError\b|\bReferenceError\b|\bSyntaxError\b/, /https?:\/\/(127\.0\.0\.1|localhost)/i,
  /\bstatus\s*(code)?\s*[:=]?\s*[45]\d\d\b/i, /\bapi[_ -]?key\b/i,
];
export const SCRUBBED = "Details are not available for this item.";

export function looksRaw(text) {
  return RAW_PATTERNS.some((re) => re.test(String(text ?? "")));
}

/** Text safe to render: the input, or a fixed placeholder if it looks like raw error output. */
export function scrub(text) {
  const s = String(text ?? "").trim();
  return looksRaw(s) ? SCRUBBED : s;
}
