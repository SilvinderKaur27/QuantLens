const config = require("../config");
const { withTimeout } = require("../lib/resilience");
const { failed } = require("../lib/agentResult");
const { runTechnicalAgent } = require("../agents/technicalAgent");
const { runOptionsAgent } = require("../agents/optionsAgent");
const { runRiskScenarioAgent } = require("../agents/riskScenarioAgent");
const { runMarketRiskAgent } = require("../agents/marketRiskAgent");
const { runFundamentalAgent } = require("../agents/fundamentalAgent");
const { runNewsAgent } = require("../agents/newsAgent");
const { runSynthesisAgent } = require("../agents/synthesisAgent");
const { detectConflicts } = require("./conflicts");

const AGENT_ORDER = ["technical", "options", "riskScenario", "marketRisk", "fundamental", "news"];

/** Run one agent in isolation: a throw or timeout becomes a contract-conformant failed result. */
async function isolate(name, fn, timeoutMs) {
  try {
    return await withTimeout(Promise.resolve().then(fn), timeoutMs, `${name} agent`);
  } catch (error) {
    return failed(name, error);
  }
}

/**
 * Runs the six agents. `include` can switch agents off (used by ablations).
 * riskScenario depends on options; everything else runs in parallel.
 */
async function runAgents(input, services, { include = {}, agentTimeoutMs = config.timeouts.agentMs, runners = {} } = {}) {
  const on = (n) => include[n] !== false;
  const run = { technical: runTechnicalAgent, options: runOptionsAgent, marketRisk: runMarketRiskAgent,
    fundamental: runFundamentalAgent, news: runNewsAgent, riskScenario: runRiskScenarioAgent, ...runners };
  const results = {};
  const tasks = [];
  const add = (name, fn) => tasks.push(isolate(name, fn, agentTimeoutMs).then((r) => { results[name] = r; }));

  if (on("technical")) add("technical", () => run.technical(input, services));
  if (on("marketRisk")) add("marketRisk", () => run.marketRisk(input, services));
  if (on("fundamental")) add("fundamental", () => run.fundamental(input, services));
  if (on("news")) add("news", () => run.news(input, services));
  if (on("options")) {
    tasks.push((async () => {
      results.options = await isolate("options", () => run.options(input, services), agentTimeoutMs);
      if (on("riskScenario")) {
        results.riskScenario = await isolate("riskScenario",
          () => run.riskScenario({ options: results.options, quantity: input.quantity }), agentTimeoutMs);
      }
    })());
  } else if (on("riskScenario")) {
    results.riskScenario = failed("riskScenario", "No valid option scenarios were supplied (options agent disabled).");
  }
  await Promise.all(tasks);
  return AGENT_ORDER.filter((n) => results[n]).map((n) => results[n]);
}

function overallStatusOf(agents) {
  const completed = agents.filter((a) => a.status === "completed").length;
  const notDone = agents.filter((a) => a.status !== "completed").length;
  if (notDone === 0) return "complete";
  return completed > 0 ? "partial" : "failed";
}

/** Legacy-shaped result for /api/agents/run: six agents + deterministic synthesis entry. */
async function runAnalysis(input = {}, services, opts = {}) {
  const agents = await runAgents(input, services, opts);
  const conflicts = detectConflicts(agents);
  const synthesis = await runSynthesisAgent({ agents, conflicts });
  const all = [...agents, synthesis];
  return { overallStatus: overallStatusOf(agents), agents: all, conflicts };
}

module.exports = { runAgents, runAnalysis, overallStatusOf, isolate, AGENT_ORDER };
