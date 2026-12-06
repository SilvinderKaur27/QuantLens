// Premium P&L of a LONG call and a LONG put across the five price scenarios.
// P&L = (scenario premium - entry premium) * quantity. Entry premium is the
// modelled base-case Black-Scholes premium (NOT a market price). Scenarios are
// instantaneous shocks: time and volatility are held fixed (no decay).
const { ClaimBuilder, result, failed, skipped, cleanMetrics, num } = require("../lib/agentResult");

const NAME = "riskScenario";
const r4 = (x) => Math.round(x * 1e4) / 1e4;

function computeRisk(options, quantity = 1) {
  const { scenarios = [], call, put, inputs = {} } = options;
  const entryCall = Number(call.price), entryPut = Number(put.price);
  const rows = scenarios
    .filter((s) => Number.isFinite(s.scenario_spot) && Number.isFinite(s.stock_change_percent)
      && Number.isFinite(s.call?.price) && Number.isFinite(s.put?.price))
    .map((s) => ({
      changePct: s.stock_change_percent, spot: s.scenario_spot,
      callPnl: r4((s.call.price - entryCall) * quantity), putPnl: r4((s.put.price - entryPut) * quantity),
      callPnlPct: entryCall > 0 ? r4((s.call.price - entryCall) / entryCall * 100) : null,
      putPnlPct: entryPut > 0 ? r4((s.put.price - entryPut) / entryPut * 100) : null,
    }));
  const strike = Number(inputs.strike), spot = Number(inputs.spot);
  const callBreakeven = strike + entryCall, putBreakeven = strike - entryPut;
  return {
    rows, entryCall, entryPut, quantity,
    breakevens: {
      call: r4(callBreakeven), callMovePct: r4((callBreakeven / spot - 1) * 100),
      put: r4(putBreakeven), putMovePct: r4((putBreakeven / spot - 1) * 100),
    },
    exposure: {
      deltaEquivalentCall: r4(Number(call.delta) * quantity), deltaEquivalentPut: r4(Number(put.delta) * quantity),
      gamma: r4(Number(call.gamma) * quantity), vegaPerVolPoint: r4(Number(call.vega_per_vol_point) * quantity),
      callThetaPerDay: r4(Number(call.theta_per_day) * quantity), putThetaPerDay: r4(Number(put.theta_per_day) * quantity),
    },
  };
}

async function runRiskScenarioAgent(input = {}) {
  const options = input.options || input.optionsResult || input;
  if (!options || options.status === "failed" || !Array.isArray(options.scenarios) || options.scenarios.length === 0
    || !options.call || !options.put) {
    return failed(NAME, "No valid option scenarios were supplied.");
  }
  try {
    const quantity = num(input.quantity) ?? 1;
    const k = computeRisk(options, quantity);
    if (!k.rows.length) throw new Error("Scenario data is incomplete or invalid.");
    const down = k.rows.reduce((a, b) => (a.changePct < b.changePct ? a : b));
    const up = k.rows.reduce((a, b) => (a.changePct > b.changePct ? a : b));
    const worstCall = k.rows.reduce((a, b) => (a.callPnl < b.callPnl ? a : b));
    const worstPut = k.rows.reduce((a, b) => (a.putPnl < b.putPnl ? a : b));
    const bestCall = k.rows.reduce((a, b) => (a.callPnl > b.callPnl ? a : b));
    const bestPut = k.rows.reduce((a, b) => (a.putPnl > b.putPnl ? a : b));
    const mDown = (c) => ({ type: "scenario", ref: String(c) });

    const metrics = cleanMetrics({
      quantity, entryCallPremium: k.entryCall, entryPutPremium: k.entryPut,
      callPnlDown: down.callPnl, callPnlDownPct: down.callPnlPct ?? undefined,
      putPnlDown: down.putPnl, putPnlDownPct: down.putPnlPct ?? undefined,
      callPnlUp: up.callPnl, callPnlUpPct: up.callPnlPct ?? undefined,
      putPnlUp: up.putPnl, putPnlUpPct: up.putPnlPct ?? undefined,
      worstCallPnl: worstCall.callPnl, worstPutPnl: worstPut.putPnl,
      bestCallPnl: bestCall.callPnl, bestPutPnl: bestPut.putPnl,
      largestDownMovePct: down.changePct, largestUpMovePct: up.changePct,
      callBreakeven: k.breakevens.call, callBreakevenMovePct: k.breakevens.callMovePct,
      putBreakeven: k.breakevens.put, putBreakevenMovePct: k.breakevens.putMovePct,
      scenariosAnalyzed: k.rows.length,
      ...Object.fromEntries(Object.entries(k.exposure).map(([a, b]) => [a, b])),
    });
    const R = (key) => ({ type: "metric", ref: `${NAME}.metrics.${key}` });
    const c = new ClaimBuilder(NAME);
    c.add(`In the ${down.changePct}% scenario a long call changes by ${down.callPnl} (${down.callPnlPct}% of its ${k.entryCall} modelled premium) and a long put by ${down.putPnl} (${down.putPnlPct}%).`,
      [mDown(down.changePct), R("callPnlDown"), R("putPnlDown")], "risk");
    c.add(`In the +${up.changePct}% scenario a long call changes by ${up.callPnl} (${up.callPnlPct}%) and a long put by ${up.putPnl} (${up.putPnlPct}%).`,
      [mDown(up.changePct), R("callPnlUp"), R("putPnlUp")], "neutral");
    c.add(`Maximum premium loss across scenarios is ${worstCall.callPnl} for the call and ${worstPut.putPnl} for the put; a long option cannot lose more than its premium.`,
      [R("worstCallPnl"), R("worstPutPnl")], "risk");
    c.add(`Breakeven at expiry: ${k.breakevens.call} for the call (${k.breakevens.callMovePct}% from spot) and ${k.breakevens.put} for the put (${k.breakevens.putMovePct}% from spot).`,
      [R("callBreakeven"), R("putBreakeven")], "neutral");
    c.add(`Greeks exposure for quantity ${quantity}: call delta-equivalent ${k.exposure.deltaEquivalentCall}, put delta-equivalent ${k.exposure.deltaEquivalentPut}, theta ${k.exposure.callThetaPerDay}/day (call) and ${k.exposure.putThetaPerDay}/day (put).`,
      [R("deltaEquivalentCall"), R("deltaEquivalentPut"), R("callThetaPerDay")], "risk");

    return result(NAME, {
      status: "completed", findings: c.findings, claims: c.claims, metrics,
      warnings: [
        "Theoretical Black-Scholes revaluation under instantaneous price shocks; not predictions and not actual portfolio P&L.",
        "Entry premium is the modelled base-case price, not a traded market premium.",
      ],
      pnlTable: k.rows,
    });
  } catch (error) {
    return failed(NAME, error);
  }
}

module.exports = { runRiskScenarioAgent, computeRisk };
