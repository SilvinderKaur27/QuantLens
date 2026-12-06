// Serves a precomputed decision-time bundle through the analytics-client interface, so the same agents
// run unchanged on historical cases. Every response was produced by the real Flask routes with as_of.
function bundleAnalytics(caseRecord) {
  const { ticker, bundle } = caseRecord;
  const guard = (t) => { if (String(t).toUpperCase() !== ticker) throw new Error(`bundle for ${ticker} asked for ${t}`); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const unavailable = (what) => async () => { throw new Error(`${what} is not available in historical (point-in-time) mode`); };
  return {
    bundleOnly: true,
    health: async () => ({ ok: true }),
    outlook: async (t) => { guard(t); return clone(bundle.outlook); },
    options: async ({ ticker: t }) => { guard(t); return clone(bundle.options); },
    marketRisk: async (t) => { guard(t); return clone(bundle.marketRisk); },
    fundamentals: unavailable("fundamentals"),
    news: unavailable("historical news"),
  };
}

/** Wrap any analytics client so repeated calls within one decision return identical snapshots. */
function snapshotAnalytics(live) {
  const memo = new Map();
  const wrap = (name) => (...args) => {
    const key = `${name}:${JSON.stringify(args)}`;
    if (!memo.has(key)) memo.set(key, Promise.resolve(live[name](...args)).then((v) => JSON.parse(JSON.stringify(v))));
    return memo.get(key).then((v) => JSON.parse(JSON.stringify(v)));
  };
  const out = { health: live.health };
  for (const n of ["outlook", "options", "marketRisk", "fundamentals", "news", "trend", "prices"]) if (live[n]) out[n] = wrap(n);
  out.snapshots = () => [...memo.keys()];
  return out;
}
module.exports = { bundleAnalytics, snapshotAnalytics };
