// Agent contract helpers. Contract: {agentName, status, findings: string[], metrics, warnings, claims}.
const { sha } = require("./llm");

const STATUSES = ["completed", "partial", "failed", "skipped"];

/** Builds findings and claims together so every finding string has a claim with evidence. */
class ClaimBuilder {
  constructor(agentName) {
    this.agentName = agentName;
    this.findings = [];
    this.claims = [];
  }
  /** evidence: [{type:"metric"|"article"|"scenario", ref}] ; stance: bullish|bearish|neutral|risk */
  add(text, evidence = [], stance = "neutral") {
    const id = `${this.agentName}.c${this.claims.length + 1}`;
    this.findings.push(text);
    this.claims.push({ id, text, evidence, stance });
    return id;
  }
}

const metricRef = (agent, key) => ({ type: "metric", ref: `${agent}.metrics.${key}` });

function result(agentName, { status = "completed", findings = [], metrics = {}, warnings = [], claims = [], ...extra } = {}) {
  return { agentName, status, findings, metrics, warnings, claims, ...extra };
}

function failed(agentName, error, extra = {}) {
  const message = error instanceof Error ? error.message : String(error || "Unknown agent error.");
  return result(agentName, { status: "failed", warnings: [message], ...extra });
}

function skipped(agentName, reason, extra = {}) {
  return result(agentName, { status: "skipped", warnings: [reason], ...extra });
}

/** Drop null/undefined/NaN so metrics hold only real numbers/strings. */
function cleanMetrics(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "number" && !Number.isFinite(v)) continue;
    out[k] = v;
  }
  return out;
}

const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));

module.exports = { ClaimBuilder, metricRef, result, failed, skipped, cleanMetrics, num, STATUSES, sha };
