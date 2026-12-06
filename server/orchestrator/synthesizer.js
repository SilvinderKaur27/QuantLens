// Evidence-grounded synthesis: schema-constrained LLM output + two automatic
// checks (numerical fidelity, claim-id validity). One retry with the error fed
// back, then a deterministic template. mode is "llm" or "fallback", never silent.
const prompts = require("../prompts/synthesis");
const { userMessage, debugRecord } = require("../lib/llmErrors");
const { checkFidelity } = require("../lib/fidelity");

const MAX_STATEMENTS = 6;

function buildPayload(agents, conflicts, outlook) {
  const usable = agents.filter((a) => a.status !== "failed" && a.status !== "skipped");
  const warnings = [];
  const agentPayload = agents.map((a) => {
    (a.warnings || []).forEach((w, i) => warnings.push({ id: `w.${a.agentName}.${i + 1}`, agent: a.agentName, text: w }));
    return {
      agent: a.agentName, status: a.status,
      claims: (a.claims || []).map((c) => ({ id: c.id, text: c.text, stance: c.stance })),
      metrics: a.metrics,
    };
  });
  return {
    outlook: outlook ? { label: outlook.label, score: outlook.score, signalsAvailable: outlook.signalsAvailable, signalsExpected: outlook.signalsExpected } : null,
    agents: agentPayload,
    conflicts: conflicts.map((c) => ({ id: c.id, severity: c.severity, agents: c.agents, description: c.description, claimIds: c.claimIds })),
    warnings,
    counts: { agentsTotal: agents.length, agentsUsable: usable.length, conflicts: conflicts.length },
  };
}

function validIdSet(payload) {
  const ids = new Set();
  payload.agents.forEach((a) => a.claims.forEach((c) => ids.add(c.id)));
  payload.conflicts.forEach((c) => ids.add(c.id));
  payload.warnings.forEach((w) => ids.add(w.id));
  return ids;
}

function allStatements(s) {
  return [s.overall, ...s.supporting, ...s.opposing, ...s.conflicts, ...s.limitations].filter(Boolean);
}

function validate(synthesis, payload) {
  const ids = validIdSet(payload);
  const stmts = allStatements(synthesis);
  const invalid = [];
  const uncited = [];
  for (const st of stmts) {
    if (!Array.isArray(st.claimIds) || st.claimIds.length === 0) uncited.push(st.text.slice(0, 80));
    for (const id of st.claimIds || []) if (!ids.has(id)) invalid.push(id);
    if (st.conflictId && !ids.has(st.conflictId)) invalid.push(st.conflictId);
  }
  const fidelity = checkFidelity(stmts.map((s) => s.text), payload);
  return {
    fidelity, claimIds: { ok: invalid.length === 0 && uncited.length === 0, invalid: [...new Set(invalid)], uncited },
    ok: fidelity.ok && invalid.length === 0 && uncited.length === 0,
  };
}

/** Deterministic template: every number is copied from the inputs, so it passes fidelity by construction. */
function templateSynthesis(payload, agents, conflicts, outlook, reason) {
  const claimsBy = (pred) => agents.flatMap((a) => (a.claims || []).filter(pred));
  const bullish = claimsBy((c) => c.stance === "bullish").slice(0, MAX_STATEMENTS);
  const bearish = claimsBy((c) => c.stance === "bearish" || c.stance === "risk").slice(0, MAX_STATEMENTS);
  const st = (c) => ({ text: c.text, claimIds: [c.id] });
  const firstClaim = agents.flatMap((a) => a.claims || [])[0];
  const outlookClaim = (agents.find((a) => a.agentName === "technical")?.claims || []).find((c) => /outlook/i.test(c.text));
  const overallText = outlook?.label
    ? `Indicator outlook is ${outlook.label}${outlook.score != null ? ` with alignment score ${outlook.score}/100 (a heuristic, not a probability)` : " (no score available)"}; ${payload.counts.agentsUsable} of ${payload.counts.agentsTotal} agents produced usable output and ${payload.counts.conflicts} conflict(s) were detected.`
    : `${payload.counts.agentsUsable} of ${payload.counts.agentsTotal} agents produced usable output and ${payload.counts.conflicts} conflict(s) were detected.`;
  return {
    overall: { text: overallText, claimIds: [outlookClaim?.id || firstClaim?.id].filter(Boolean) },
    supporting: bullish.map(st), opposing: bearish.map(st),
    conflicts: conflicts.map((c) => ({ text: c.description, claimIds: [c.id], conflictId: c.id })),
    limitations: payload.warnings.slice(0, 5).map((w) => ({ text: w.text, claimIds: [w.id] })),
    reason,
  };
}

async function synthesize({ agents, conflicts = [], outlook = null, llm, maxAttempts = 2 }) {
  const payload = buildPayload(agents, conflicts, outlook);
  const base = { promptVersion: prompts.VERSION, model: llm?.model || null };
  if (!llm || (llm.available && !llm.available())) {
    return { mode: "fallback", fallbackReason: "LLM unavailable (no API key configured).", ...base, attempts: 0,
      ...templateSynthesis(payload, agents, conflicts, outlook), checks: validate(templateSynthesis(payload, agents, conflicts, outlook), payload) };
  }
  if (payload.counts.agentsUsable === 0) {
    const t = templateSynthesis(payload, agents, conflicts, outlook);
    return { mode: "fallback", fallbackReason: "No agent produced usable output.", ...base, attempts: 0, ...t, checks: validate(t, payload) };
  }
  let feedback = null;
  const attemptsLog = [];
  const debug = [];
  const metas = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const { json, meta } = await llm.generateJson({
        name: "synthesis", promptVersion: prompts.VERSION, system: prompts.system,
        user: prompts.buildUser(payload, feedback), schema: prompts.schema, temperature: 0,
        cacheSalt: attempt > 1 ? "retry" : "",
      });
      metas.push(meta);
      const checks = validate(json, payload);
      attemptsLog.push({ attempt, ok: checks.ok, fidelityOk: checks.fidelity.ok, claimIdsOk: checks.claimIds.ok });
      if (checks.ok) {
        return { mode: "llm", ...base, attempts: attempt, attemptsLog, ...json, checks, llmMeta: metas };
      }
      feedback = [
        checks.fidelity.ok ? null : `Numbers not found in the input (do not use them): ${checks.fidelity.unsupported.map((u) => u.token).join(", ")}`,
        checks.claimIds.invalid.length ? `Unknown ids cited: ${checks.claimIds.invalid.join(", ")}` : null,
        checks.claimIds.uncited.length ? `Statements without any claim id: ${checks.claimIds.uncited.join(" | ")}` : null,
      ].filter(Boolean).join("\n");
    } catch (error) {
      attemptsLog.push({ attempt, ok: false, error: userMessage(error) });
      debug.push(debugRecord(`synthesis attempt ${attempt}`, error));
      feedback = "The previous call failed.";
      if (error.name === "LLMUnavailableError" || error.name === "LLMDeadlineError") break;
    }
  }
  const t = templateSynthesis(payload, agents, conflicts, outlook);
  const lastErr = attemptsLog.length && attemptsLog.every((a) => a.error) ? attemptsLog[attemptsLog.length - 1].error : null;
  return { mode: "fallback", fallbackReason: lastErr ? lastErr
      : `LLM output failed validation after ${attemptsLog.length} attempt(s).`,
    ...base, attempts: attemptsLog.length, attemptsLog, ...t, checks: validate(t, payload), llmMeta: metas,
    ...(debug.length ? { _debug: debug } : {}) };
}

module.exports = { synthesize, buildPayload, validate, templateSynthesis };
