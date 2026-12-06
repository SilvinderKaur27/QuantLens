// Legacy "synthesis" agent kept for /api/agents/run UI compatibility. It no longer
// keyword-matches finding text: it summarises claim stances and detected conflicts.
const { result, failed } = require("../lib/agentResult");

async function runSynthesisAgent(input = {}) {
  const agents = Array.isArray(input.agents) ? input.agents : [];
  const conflicts = Array.isArray(input.conflicts) ? input.conflicts : [];
  const completed = agents.filter((a) => a.status === "completed" || a.status === "partial");
  if (completed.length === 0) return failed("synthesis", "No agents completed successfully.");

  const stance = (s) => completed.flatMap((a) => (a.claims || []).filter((c) => c.stance === s));
  const bullish = stance("bullish"), bearish = stance("bearish"), risk = stance("risk");
  const findings = [`Analysis completed by ${completed.length} agents.`];
  if (bullish.length) findings.push(`${bullish.length} positive signals were identified.`);
  if (bearish.length) findings.push(`${bearish.length} negative signals were identified.`);
  findings.push(bullish.length > bearish.length ? "Overall interpretation: positive signals currently outnumber negative ones."
    : bearish.length > bullish.length ? "Overall interpretation: negative signals currently outnumber positive ones."
      : "Overall interpretation: signals are mixed or neutral.");
  if (risk.length) findings.push(`${risk.length} risk-related observations require attention.`);
  for (const c of conflicts) findings.push(`Conflict (${c.severity}): ${c.description}`);
  return result("synthesis", {
    status: "completed", findings, metrics: {
      agentsAnalyzed: completed.length, bullishSignals: bullish.length, bearishSignals: bearish.length,
      riskSignals: risk.length, conflicts: conflicts.length,
    },
    claims: [],
    supportingEvidence: { bullish: bullish.map((c) => c.text), bearish: bearish.map((c) => c.text), risks: risk.map((c) => c.text) },
    warnings: ["Rule-based tally of agent claim stances, not a prediction.", "Signal counts do not represent probabilities of market movement."],
  });
}

module.exports = { runSynthesisAgent };
