const crypto = require("crypto");
const config = require("../config");
const { runAgents, overallStatusOf } = require("./runAnalysis");
const { detectConflicts, THRESHOLDS } = require("./conflicts");
const { synthesize } = require("./synthesizer");
const { withDeadline } = require("../lib/llm");
const synthesisPrompt = require("../prompts/synthesis");
const eventsPrompt = require("../prompts/events");
const { RULES: FUNDAMENTAL_RULES } = require("../agents/fundamentalAgent");

const TIME_CONVENTION = "T = days/365 (calendar); volatility annualised with sqrt(252). Mixed convention, kept deliberately.";

function resolveEvidence(agents) {
  const byName = Object.fromEntries(agents.map((a) => [a.agentName, a]));
  const out = [];
  for (const a of agents) {
    for (const c of a.claims || []) {
      const resolved = (c.evidence || []).map((e) => {
        let value = null;
        if (e.type === "metric") {
          const [agent, , key] = e.ref.split(".");
          value = byName[agent]?.metrics?.[key] ?? null;
        } else if (e.type === "article") {
          const art = (byName.news?.articles || []).find((x) => x.id === e.ref);
          value = art ? { title: art.title, url: art.url, source: art.source, publishedAt: art.published_at } : null;
        } else if (e.type === "scenario") {
          const row = (byName.riskScenario?.pnlTable || []).find((r) => String(r.changePct) === e.ref)
            || (byName.options?.scenarios || []).find((r) => String(r.stock_change_percent) === e.ref);
          value = row || null;
        }
        return { ...e, value };
      });
      out.push({ claimId: c.id, agent: a.agentName, text: c.text, stance: c.stance, evidence: resolved });
    }
  }
  return out;
}

function newsRecencyDays(news, asOf) {
  const dates = (news?.articles || []).map((a) => Date.parse(a.published_at)).filter(Number.isFinite);
  if (!dates.length) return null;
  const ref = asOf ? Date.parse(asOf) : Date.now();
  return Math.max(0, Math.round((ref - Math.max(...dates)) / 86400000));
}

async function buildReport(input, services, opts = {}) {
  const started = Date.now();
  services = { ...services, llm: withDeadline(services.llm) };   // 25 s shared budget for event extraction + synthesis
  const agents = await runAgents(input, services, opts);
  const conflicts = detectConflicts(agents);
  const by = Object.fromEntries(agents.map((a) => [a.agentName, a]));
  const outlook = { stock: by.technical?.outlook || null, market: by.marketRisk?.benchmarkOutlook || null };
  const synthesis = await synthesize({ agents, conflicts, outlook: outlook.stock, llm: services.llm });

  // Raw provider errors: server logs and meta.debug only, never in agent/synthesis fields.
  const debug = [];
  for (const a of agents) if (a._debug) { debug.push(...a._debug); delete a._debug; }
  if (synthesis._debug) { debug.push(...synthesis._debug); delete synthesis._debug; }

  const completed = agents.filter((a) => a.status === "completed").map((a) => a.agentName);
  const notCompleted = agents.filter((a) => a.status !== "completed").map((a) => ({ agent: a.agentName, status: a.status }));
  const baseUncertainty = by.technical?.uncertainty || {
    dataCompleteness: null, dataRecencyDays: null, indicatorAgreement: null, conflictCount: null };
  const uncertainty = {
    ...baseUncertainty,
    conflictCount: conflicts.length,
    agentCoverage: { completed: completed.length, total: agents.length, notCompleted },
    newsRecencyDays: newsRecencyDays(by.news, input.asOf),
    notes: "Components are separate by design; no blended confidence number is produced.",
  };

  const latencyMs = Date.now() - started;
  const generatedAt = new Date().toISOString();
  const reportId = `${input.ticker}-${generatedAt.replace(/[-:.TZ]/g, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;
  const options = by.options || {};
  return {
    reportId,
    inputs: { ticker: input.ticker, strike: input.strike, days: input.days, rate: input.rate,
      marketTicker: input.marketTicker || config.defaultBenchmark, asOf: input.asOf || null,
      dividendYield: input.dividendYield ?? 0, quantity: input.quantity ?? 1 },
    assumptions: {
      model: options.model || "Black-Scholes", exerciseStyle: "European",
      timeConvention: TIME_CONVENTION, thetaConvention: "per calendar day (annual / 365)",
      volatility: options.assumptions?.volatility ?? null, volatilitySource: options.assumptions?.volatility_source ?? null,
      riskFreeRate: options.assumptions?.risk_free_rate ?? input.rate, dividendYield: options.assumptions?.dividend_yield ?? 0,
      scenarioShocks: "instantaneous price shocks of -10/-5/0/+5/+10%; time and volatility held fixed",
      entryPremium: "modelled base-case premium, not a market quote",
      outlookRule: "docs/CONFIDENCE_RULE.md (indicator alignment; not a probability)",
      conflictThresholds: THRESHOLDS, fundamentalRules: FUNDAMENTAL_RULES,
    },
    quant: {
      indicators: by.technical?.indicators || null,
      options: options.status === "completed" ? { call: options.call, put: options.put, inputs: options.inputs, scenarios: options.scenarios } : null,
      riskScenario: by.riskScenario?.pnlTable || null,
      marketRisk: by.marketRisk?.metrics || null,
      fundamentals: by.fundamental?.metrics || null,
    },
    outlook,
    overallStatus: overallStatusOf(agents),
    agents,
    conflicts,
    synthesis,
    uncertainty,
    evidence: resolveEvidence(agents),
    meta: {
      modelVersion: synthesis.model || services.llm?.model || null,
      promptVersion: { synthesis: synthesisPrompt.VERSION, events: eventsPrompt.VERSION },
      latencyMs, mode: synthesis.mode, generatedAt,
      stale: agents.some((a) => a.stale === true),
      ...(debug.length ? { debug } : {}),
    },
  };
}

/** Map a report to the {summary, outlook} strings the existing UI renders. */
function toExplanation(report) {
  const s = report.synthesis;
  const join = (arr) => arr.map((x) => x.text).join(" ");
  return {
    summary: [s.overall?.text, join(s.supporting || []), join(s.opposing || [])].filter(Boolean).join(" "),
    outlook: [join(s.conflicts || []), join(s.limitations || [])].filter(Boolean).join(" "),
    mode: s.mode,
  };
}

module.exports = { buildReport, toExplanation, resolveEvidence };
