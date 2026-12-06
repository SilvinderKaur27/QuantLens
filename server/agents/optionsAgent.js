const { ClaimBuilder, metricRef, result, failed, cleanMetrics, num } = require("../lib/agentResult");

const NAME = "options";

async function runOptionsAgent(input = {}, services = {}) {
  const ticker = typeof input.ticker === "string" ? input.ticker.trim().toUpperCase() : "";
  if (!ticker) return failed(NAME, "A valid ticker symbol is required.");
  try {
    const d = await services.analytics.options({
      ticker, strike: input.strike, days: input.days, rate: input.rate,
      volatility: input.volatility, dividendYield: input.dividendYield, asOf: input.asOf,
    });
    const { call, put, assumptions = {}, inputs = {}, scenarios = [] } = d;
    if (!call || !put || !Number.isFinite(Number(call.price)) || !Number.isFinite(Number(put.price))) {
      throw new Error("Options service response is missing valid call or put prices.");
    }
    const metrics = cleanMetrics({
      spot: num(inputs.spot), strike: num(inputs.strike),
      callPrice: num(call.price), putPrice: num(put.price),
      callDelta: num(call.delta), putDelta: num(put.delta),
      gamma: num(call.gamma), vega: num(call.vega), vegaPerVolPoint: num(call.vega_per_vol_point),
      callThetaPerDay: num(call.theta_per_day), putThetaPerDay: num(put.theta_per_day),
      callRho: num(call.rho), putRho: num(put.rho),
      daysToExpiry: num(assumptions.days_to_expiry), volatility: num(assumptions.volatility),
      riskFreeRate: num(assumptions.risk_free_rate), dividendYield: num(assumptions.dividend_yield),
      volatilitySource: assumptions.volatility_source, scenarioCount: scenarios.length,
    });
    const c = new ClaimBuilder(NAME);
    const R = (k) => metricRef(NAME, k);
    const { spot, strike } = metrics;
    if (spot !== undefined && strike !== undefined) {
      c.add(spot > strike ? `Spot (${spot}) is above the strike (${strike}): the call is in the money and the put is out of the money.`
        : spot < strike ? `Spot (${spot}) is below the strike (${strike}): the call is out of the money and the put is in the money.`
          : "The call and put are at the money.", [R("spot"), R("strike")], "neutral");
    }
    c.add(`Modelled call price is ${metrics.callPrice} and put price is ${metrics.putPrice} (Black-Scholes, European; theoretical, not a market quote).`, [R("callPrice"), R("putPrice")], "neutral");
    if (metrics.callDelta !== undefined) c.add(`Call delta is ${metrics.callDelta} and put delta is ${metrics.putDelta}: sensitivity of option price to a small move in the underlying.`, [R("callDelta"), R("putDelta")], "neutral");
    if (metrics.gamma !== undefined) c.add(`Gamma is ${metrics.gamma} per unit of spot and vega is ${metrics.vegaPerVolPoint} per volatility point.`, [R("gamma"), R("vegaPerVolPoint")], "neutral");
    if (metrics.callThetaPerDay !== undefined) c.add(`Theta is ${metrics.callThetaPerDay} per calendar day for the call and ${metrics.putThetaPerDay} for the put.`, [R("callThetaPerDay"), R("putThetaPerDay")], "risk");
    if (scenarios.length) {
      const lo = scenarios[0], hi = scenarios[scenarios.length - 1];
      c.add(`Across the ${scenarios.length} price scenarios the call price moves from ${lo.call.price} to ${hi.call.price} and the put price from ${lo.put.price} to ${hi.put.price}.`, [R("scenarioCount")].concat([{ type: "scenario", ref: `${lo.stock_change_percent}` }, { type: "scenario", ref: `${hi.stock_change_percent}` }]), "neutral");
    }
    c.add(`Volatility used: ${metrics.volatility} (${metrics.volatilitySource}); this is historical, not implied, volatility.`, [R("volatility")], "neutral");

    const warnings = [d.price_source].filter(Boolean);
    if (d.stale) warnings.push("Price data is stale (served from cache after a fetch failure).");
    return result(NAME, {
      status: "completed", ticker, model: d.model, exerciseStyle: d.exercise_style,
      findings: c.findings, claims: c.claims, metrics, warnings, scenarios, assumptions,
      inputs, call, put, stale: !!d.stale, source: "analytics /options",
    });
  } catch (error) {
    return failed(NAME, error, { ticker });
  }
}

module.exports = { runOptionsAgent };
