const fs = require("fs");
const path = require("path");
const os = require("os");

const fx = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", `${name}.json`), "utf8"));
const clone = (x) => JSON.parse(JSON.stringify(x));

const NEWS = {
  ticker: "RELIANCE.NS", count: 3, note: "Headline + snippet only; full article text is not retrieved.",
  refresh: { warnings: [] },
  articles: [
    { id: "RELIANCE.NS:a1", title: "Reliance Q2 profit rises 12% on retail strength", text: "Reliance Q2 profit rises 12% on retail strength. Net profit beat estimates.", url: "https://x.com/1", source: "Mint", published_at: "2025-09-29T08:00:00+00:00" },
    { id: "RELIANCE.NS:a2", title: "Reliance faces regulator probe over telecom pricing", text: "Reliance faces regulator probe over telecom pricing. SEBI has sought details.", url: "https://x.com/2", source: "ET", published_at: "2025-09-28T08:00:00+00:00" },
    { id: "RELIANCE.NS:a3", title: "Ambani zodiac sign explained", text: "Ambani zodiac sign explained.", url: "https://x.com/3", source: "Blog", published_at: "2025-09-27T08:00:00+00:00" },
  ],
};

function fakeAnalytics(overrides = {}) {
  const calls = [];
  const rec = (name, impl) => async (...args) => { calls.push({ name, args }); return impl(...args); };
  const client = {
    calls,
    health: rec("health", async () => ({ ok: true, service: "stock-helper-analytics" })),
    outlook: rec("outlook", async () => clone(fx("outlook_reliance"))),
    options: rec("options", async () => clone(fx("options_reliance"))),
    marketRisk: rec("marketRisk", async () => clone(fx("marketrisk_reliance"))),
    fundamentals: rec("fundamentals", async () => clone(fx("fundamentals_x"))),
    news: rec("news", async () => clone(NEWS)),
    trend: rec("trend", async () => clone(fx("outlook_reliance").indicators)),
    prices: rec("prices", async () => ({ ticker: "X", history: [] })),
    get: rec("get", async () => ({})),
  };
  for (const [k, v] of Object.entries(overrides)) client[k] = rec(k, v);
  return client;
}

/** Scripted LLM: responses is an array of values or functions(req) consumed in order (last one repeats). */
function fakeLLM(responses = [], { available = true, model = "fake-model" } = {}) {
  const requests = [];
  let i = 0;
  return {
    model, requests, available: () => available,
    async generateJson(req) {
      requests.push(req);
      const r = responses[Math.min(i++, responses.length - 1)];
      const json = typeof r === "function" ? r(req) : r;
      if (json instanceof Error) throw json;
      return { json, meta: { name: req.name, model, promptVersion: req.promptVersion, latencyMs: 5, tokens: { input: 10, output: 5 }, cached: false } };
    },
  };
}

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "quantlens-"));
const baseInput = { ticker: "RELIANCE.NS", strike: 1400, days: 30, rate: 0.05 };

module.exports = { fx, clone, fakeAnalytics, fakeLLM, tmpDir, baseInput, NEWS };
