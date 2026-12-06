// Provider/LLM errors never reach user-facing fields. Raw text stays in server logs and report.meta.debug.
const SUFFIX = "rule-based summary shown";
const MESSAGES = {
  quota: `AI service quota reached; ${SUFFIX}`,
  timeout: `AI service did not respond in time; ${SUFFIX}`,
  other: `AI service unavailable; ${SUFFIX}`,
};

function classify(error) {
  const text = `${error?.name || ""} ${error?.message || error || ""}`;
  if (error?.status === 429 || /RESOURCE_EXHAUSTED|\b429\b|quota|rate.?limit/i.test(text)) return "quota";
  if (/Timeout|Deadline|timed out|AbortError|time budget/i.test(text)) return "timeout";
  return "other";
}

/** Short, safe message for any LLM-related error. */
function userMessage(error) {
  return MESSAGES[classify(error)] + ".";
}

/** Log the raw error server-side and return it as a debug record. */
function debugRecord(where, error) {
  const raw = String(error?.message || error);
  console.error(`LLM error in ${where}:`, raw.slice(0, 500));
  return { where, kind: classify(error), raw: raw.slice(0, 1000) };
}

const NEWS_UNAVAILABLE = "News data temporarily unavailable.";

module.exports = { NEWS_UNAVAILABLE, userMessage, debugRecord, classify, MESSAGES };
