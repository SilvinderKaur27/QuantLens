# 03 Architecture and data flow

Who this is for: a student who must explain how QuantLens is built and what happens when you press Analyze.
Sources read: `server/app.js`, `server/config.js`, `server/lib/{analytics,llm,resilience,results,reportStore}.js`,
`server/orchestrator/{runAnalysis,report,conflicts,synthesizer}.js`, `server/agents/*.js`, `analytics/{app,data,confidence}.py`,
`client/src/App.jsx`. I read the code; I did not run a live request for this file.

## 1. The four parts

```
 Browser (React 19 + Vite, port 5173)
    |  HTTP/JSON  (client/src/App.jsx, client/src/api)
    v
 Express server (Node, port 5000)   server/app.js
    |  - checks inputs, runs the 6 agents, rule-based conflict checker, synthesis, caching, saving reports
    |  - calls Gemini (the only AI)   server/lib/llm.js
    |  HTTP/JSON (retry + timeout)    server/lib/analytics.js
    v
 Flask analytics service (Python, port 5001)   analytics/app.py
    |  - ALL the maths: indicators, Black-Scholes, Monte Carlo, beta, fundamentals, news retrieval
    v
 yfinance (Yahoo Finance data) and news sources (Google News RSS, yfinance news)
```

Ports and addresses are defaults in `server/config.js` (`PORT` 5000, `PYTHON_URL` http://127.0.0.1:5001) and the
client origin 5173.

**Gemini's role (and its limits).** Gemini is used in three places only:
1. **Synthesis**: rewriting the agents' findings into a structured summary (`server/orchestrator/synthesizer.js`).
2. **News event extraction**: pulling "events" out of article text (`server/lib/events.js`, `server/prompts/events.js`).
3. **Benchmark classification head**: the S1/S2/S3 systems in the benchmark (`server/prompts/classify.js`, see file 04).

Gemini never computes a price, indicator, Greek or score. Every number it writes is checked against the inputs (below).

## 2. The six agents and their common contract

Agents live in `server/agents/`: **technical, options, riskScenario, marketRisk, fundamental, news**.
(A seventh, `synthesisAgent.js`, is a legacy bookkeeping entry that only counts claim stances; it makes no AI call.)

Every agent returns the same shape (`server/lib/agentResult.js`):

```
{ agentName, status: "completed" | "partial" | "failed" | "skipped",
  findings: [text...], metrics: {name: number...}, warnings: [text...],
  claims: [ { id, text, evidence: [ {type: "metric"|"article"|"scenario", ref} ], stance: "bullish"|"bearish"|"neutral"|"risk" } ] }
```

- A **finding** is a plain sentence. A **claim** is a finding plus an id, a stance and pointers to the evidence
  (which metric, article or scenario row supports it). `ClaimBuilder` builds both at once so they cannot drift apart.
- **Isolation** (`runAnalysis.js`, `isolate()`): each agent runs inside a try/catch and a timeout (default
  `AGENT_TIMEOUT_MS` 90,000 ms). A crash or timeout becomes a "failed" result; the other agents carry on.
- **Order:** technical, marketRisk, fundamental and news start in parallel. riskScenario waits for options because it
  reuses the options agent's scenario prices.
- **Overall status** (`overallStatusOf`): "complete" if every agent is completed; "partial" if at least one completed
  and some did not; "failed" if none completed.

What each agent does:

| Agent | Calls (Flask) | Main output |
|---|---|---|
| technical | `/trend`, `/outlook` | indicators, outlook label and score, claims with stances |
| options | `/options` | call/put prices, Greeks, 5 scenarios, volatility source |
| riskScenario | none (uses options result) | P&L per scenario = (scenario premium - entry premium) x quantity; breakevens |
| marketRisk | `/marketrisk` | beta, correlation, volatilities, relative returns, benchmark outlook |
| fundamental | `/fundamentals` | ratios, bands (generic thresholds), strength from votes |
| news | `/news` + Gemini | articles; events kept only if the quoted excerpt is found verbatim in the article |

## 3. Conflict checker, synthesizer and the fallback

**Conflict checker** (`server/orchestrator/conflicts.js`): pure rules, no AI, nine of them (listed in file 02). Thresholds:
volatility 0.35, volatility ratio 1.5, call downside -50 %.

**Synthesizer** (`server/orchestrator/synthesizer.js`):
1. Builds a payload of agent claims (at most 6 bullish and 6 bearish/risk statements), conflicts and the outlook.
2. Asks Gemini for JSON in a fixed schema (temperature 0).
3. **Two checks** on the reply (`validate`):
   - *Numerical fidelity* (`server/lib/fidelity.js`): every number in the text must appear in the input within rounding (0 and 1 are always allowed).
   - *Claim ids*: every statement must cite ids, and every cited id must exist.
4. If a check fails, it retries with feedback, up to **2 attempts**.
5. If it still fails, or if the LLM is unavailable, it returns a **deterministic template** (the fallback), built from the same claims.

**How `synthesis.mode` is set** (`synthesizer.js`):
- `"llm"` only if an attempt passes both checks.
- `"fallback"` with a `fallbackReason` otherwise:
  - "LLM unavailable (no API key configured)." (`attempts` 0)
  - "No agent produced usable output."
  - the safe error message, when every attempt errored (a deadline or unavailable error stops the loop at once)
  - "LLM output failed validation after N attempt(s)."

**How `explanation.mode` is set:** `toExplanation(report)` in `report.js` copies `synthesis.mode`, and builds
`{summary, outlook, mode}` (summary = overall text + supporting + opposing; outlook = conflicts + limitations text).
So `explanation.mode` and `synthesis.mode` are the same value. `/api/explain` also returns `synthesisMode` separately.
The UI's badge follows `explanation.mode` (file 02).

## 4. Time limits, retries and error handling

From `server/config.js` (environment variables can change them):

| Setting | Default |
|---|---|
| Flask call timeout | 25,000 ms (news 45,000 ms; health 3,000 ms) |
| Retries on a transient failure | 2, exponential back-off: base 400 ms, x2, max 4,000 ms |
| Per agent | 90,000 ms |
| One Gemini call | 15,000 ms |
| Total Gemini budget for one report (events + synthesis) | 25,000 ms, shared (`withDeadline` in `llm.js`) |
| Gemini rate-limit wait | if the provider asks to wait more than 5,000 ms, fail at once |
| Model | `GEMINI_MODEL`, code default `gemini-3.1-flash-lite` (health shows the real one) |

Error handling rules seen in the code:
- Bad input -> 400 with a clear message (`parseAnalysisInput`). Unknown ticker -> 404 (`precheckTicker`, before any agent or Gemini call).
- Flask unreachable -> 503 "Analytics service is not running."; Flask 502 is passed through.
- An agent failing never fails the whole report; it shows as "Unavailable".
- Raw provider/Gemini error text goes **only** to server logs and `report.meta.debug`; agent and synthesis fields get a short safe message.
- The client scrubs messages again (`client/src/lib/safeError.js`).
- If saving the report file fails, the report is still returned with a warning.

**Caching** (three layers):
1. **Flask price cache** (`analytics/data.py`): per ticker and range, default `max_age_seconds=300` (5 minutes). If a live fetch fails and an old copy exists, it serves the old copy and sets `stale=True`, which agents turn into the warning "Price data is stale...".
2. **Express report cache** (`server/app.js` `getReport`): key = SHA-1 of the JSON input, TTL `REPORT_CACHE_TTL_MS` 60,000 ms, at most 50 entries.
3. **Stored reports** (`server/lib/reportStore.js`): every report is saved as JSON under `data/reports/`; the last 50 are kept (`REPORTS_KEPT`).
Also: an optional Gemini response cache directory (configurable) in `llm.js`.

**Point-in-time support.** Many Flask routes accept `as_of` (a date). `analytics/data.py` keeps only rows dated on or before it. This is how the benchmark avoids using future data. Fundamentals do not support `as_of` (latest snapshot only).

## 5. Every API route

### Express (what the browser calls, `server/app.js`)

Ticker rule: `^[A-Z0-9.^=-]{1,30}$` after trimming and upper-casing (so `reliance.ns` becomes `RELIANCE.NS`).

| Method and path | Input | Output |
|---|---|---|
| GET `/api/health` | none | `{ok, service, status: ok or degraded, express, analytics, llm: {configured, model}, time}` |
| GET `/api/analytics-health` | none | Flask health, or 503 |
| GET `/api/stock/:ticker` and `/api/prices/:ticker` | `range`, `as_of` (query) | price history rows (Flask `/prices`) |
| GET `/api/trend/:ticker` | `as_of` | indicators (Flask `/trend`) |
| GET `/api/outlook/:ticker` | `as_of` | `{outlook: {label, score, signals...}, ...}` then wrapped by `applyCalibration`: adds `calibration: {status: "withheld", reason}` (a calibrated probability is added only if `exposeCalibratedProbability` were true; it is false) |
| GET `/api/options/:ticker` | **required** `strike`, `days`, `rate` (numbers); optional `volatility`, `dividend_yield`, `as_of`, `mc` | call/put price and Greeks, `assumptions`, `inputs`, `scenarios` (Flask `/options`) |
| GET `/api/options-chain/:ticker` | none | option chain (Flask `/optionschain`); not used by the ten pages I read |
| GET `/api/fundamentals/:ticker` | none | fundamentals snapshot |
| GET `/api/news/:ticker` | `as_of`, `days`, `limit` | articles |
| GET `/api/market-risk/:ticker` | `benchmark`, `as_of` | beta, correlation etc. |
| POST `/api/agents/run` | JSON `{ticker, strike, days, rate}` plus optional `volatility, dividendYield, quantity, marketTicker, asOf, includeNews}` | `{overallStatus, agents: [6 agents + synthesis entry], conflicts, reportId}` |
| POST `/api/report` | same; `fresh: true` skips the cache | the full structured report (inputs, assumptions, quant, outlook, agents, conflicts, synthesis, uncertainty, evidence, meta) |
| POST `/api/explain` | same | `{ticker, explanation: {summary, outlook, mode}, synthesisMode, reportId}`; 502 on failure |
| POST `/api/analyze` | same | `{ticker, analysis, aiStatus: "completed" or "fallback", explanation, aiError, reportId}` |
| GET `/api/watchlist`, POST `/api/watchlist` `{ticker}`, DELETE `/api/watchlist/:ticker` | | `{tickers: [...]}` (a JSON file) |
| GET `/api/backtest/summary` | none | benchmark summary read from `results/` |
| GET `/api/calibration` | none | `results/calibration.json` contents, or `{available: false, exposeCalibratedProbability: false, reason}` |
| GET `/api/reports`, GET `/api/reports/:id` | | stored report list / one report (404 if missing) |
| GET `/api/evidence/:reportId` | | the evidence list of a stored report |
| anything else | | 404 `{error: "Not found."}` |

`POST /api/analysis/run` **does not exist** in the code (the older report text lists it; see `DOC_CONFLICTS.md`).
Body limit is 100 KB; CORS allows only the configured client origins.
Validation (`parseAnalysisInput`): strike, days and rate must be numbers; strike and days must be positive;
volatility, if given, must be positive.

### Flask (Python, `analytics/app.py`)

Routes: `/health`, `/prices` (`ticker`, `range`, `as_of`), `/trend` (`ticker`, `as_of`), `/outlook` (`ticker`, `as_of`),
`/marketrisk` (`ticker`, `benchmark`, `as_of`), `/options` (`ticker`, `strike`, `days`, `rate`, optional `volatility`,
`dividend_yield`, `as_of`, `mc`), `/fundamentals` (`ticker`; refuses `as_of`), `/news` (`ticker`, `as_of`, `days`, `limit`,
`q`, `refresh`), `/optionschain` (`ticker`, `type`), `/impliedvol`. I listed these from the Express client
(`server/lib/analytics.js`) and the grep of `request.args`; I did not read `/optionschain` or `/impliedvol` in detail.

## 6. Step-by-step: one Analyze click

Using `client/src/App.jsx` and the server code. Example: ticker `RELIANCE.NS`, benchmark `^NSEI`, strike 1350, 30 days, rate 5%.

1. **Validate in the browser.** The UI checks the fields (`TopBar.jsx`; the rate text is sent as a decimal, 5 -> 0.05).
2. **Six quick calls in parallel** (App.jsx lines ~91-106): `GET /api/stock/RELIANCE.NS`, `/api/trend/RELIANCE.NS`, `/api/options/RELIANCE.NS?strike=1350&days=30&rate=0.05`, `/api/trend/^NSEI`, `/api/outlook/RELIANCE.NS`, `/api/outlook/^NSEI`.
3. **Express** checks the ticker pattern, proxies each to Flask with a 25 s timeout and up to 2 retries.
4. **Flask** gets prices (cache 5 min, else yfinance with adjusted closes), computes indicators (`indicators.py`), the outlook (`confidence.py`), options (`blackscholes.py`; 126-session historical volatility; five shocks). `/api/outlook` goes through `applyCalibration` (probability withheld).
5. The browser stores the result and the **Overview and quantitative pages can render now** (the page does not wait for the agents).
6. **`POST /api/agents/run`** `{ticker, strike, days, rate}`: Express parses and validates, runs `precheckTicker` (a trend call that returns a 404/400 early for bad tickers), then `getReport`.
7. **`getReport`** -> `buildReport`: wraps the LLM with the 25 s shared deadline, runs the six agents (isolated, parallel except riskScenario after options), then `detectConflicts`, then `synthesize` (Gemini, two checks, up to 2 attempts, else fallback), builds uncertainty, resolves each claim's evidence, saves the JSON, caches it for 60 s.
8. Express adds the legacy synthesis entry (`runSynthesisAgent`, counts stances) and returns `{overallStatus, agents (6 + synthesis), conflicts, reportId}`. The browser fills Agent Findings, Market Risk, Fundamentals, News, the Overview agent card.
9. **`POST /api/explain`** `{ticker, strike, days, rate, marketTicker}`: builds (or reuses) the report and returns `explanation` and `mode`. The browser fills Synthesis and the Overview notes.
10. If any step fails, only that part shows an error or the rule-based fallback; the rest of the screen stays.

### Two things I noticed while tracing (reading code only, not measured)

- **Likely two report builds per click.** `/api/agents/run` is sent without `marketTicker`; `/api/explain` is sent with it. The cache key is the SHA-1 of the whole parsed input, so the two keys differ, and I expect the six agents and the Gemini synthesis to run twice per click (in `getReport`). I did not time or log it. The comment in `app.js` ("report cache: agents/run -> explain reuse") shows reuse was the intent.
- **The Benchmark box may not reach the agents.** Because `/api/agents/run` omits `marketTicker`, `marketRiskAgent.js` (`input.marketTicker || ... || defaultBenchmark`) would use the default `^NSEI`, whatever you type in the Benchmark box. The two `/api/outlook` and `/api/trend` calls and the `/api/explain` call do use your benchmark. So, with a non-default benchmark, the Market Risk page numbers could be for `^NSEI` while the benchmark outlook card is for your typed one. With the default benchmark nothing is visible. I did not change code or test this; it needs a quick check by the project owner.

## 7. Files for each part (map)

| Need | Where |
|---|---|
| Indicators | `analytics/indicators.py` |
| Outlook rule | `analytics/confidence.py` |
| Black-Scholes, Greeks, implied volatility | `analytics/blackscholes.py` |
| Monte Carlo | `analytics/montecarlo.py` |
| Historical volatility | `analytics/historical_volatility.py` |
| Beta, correlation | `analytics/marketrisk.py` |
| Fundamentals | `analytics/fundamentals.py` |
| News retrieval (Chroma store) | `analytics/news_retrieval.py` |
| Price data and cache | `analytics/data.py` |
| Agents | `server/agents/*.js` |
| Orchestration | `server/orchestrator/{runAnalysis,report,conflicts,synthesizer}.js` |
| Gemini client, deadline, retry | `server/lib/{llm,resilience}.js` |
| Number check | `server/lib/fidelity.js` |
| Results reader | `server/lib/results.js` |
| Prompts | `server/prompts/{synthesis,events,classify,judge}.js` |
| Benchmark | `evaluation/` (Python) and `server/benchmark`, `server/evaluation` (Node); file 04 |

## What I did not verify

- No live request was made; the click trace is from reading code.
- I did not read `server/lib/events.js` or `server/lib/llm.js` line by line beyond the configuration they use, so the exact prompts and cache details are from the config and summaries of those files.
- Port numbers other than the config defaults were not checked on a running machine.
