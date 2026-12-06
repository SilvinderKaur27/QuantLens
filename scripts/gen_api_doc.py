"""Regenerates docs/API.md examples from server/test/fixtures (real engine output)."""
import json
from pathlib import Path

R = Path(__file__).resolve().parents[1]
o = json.load(open(R / "server/test/fixtures/outlook_reliance.json"))
op = json.load(open(R / "server/test/fixtures/options_reliance.json"))
ind = o["indicators"]
trend = {k: ind.get(k) for k in ("price", "sma50", "priceVsSma50", "rsi", "rsiSignal", "macd", "macdSignal",
                                 "macdHistogram", "macdMomentum", "hv20", "bollinger", "volume", "supportResistance",
                                 "momentum", "lastBarDate")}
outlook = {"ticker": "RELIANCE.NS", "outlook": {k: o["outlook"][k] for k in ("label", "score", "signalsAvailable", "signalsExpected", "signals", "detail")},
           "uncertainty": o["uncertainty"], "indicators": "{ ... same object as /api/trend ... }", "lastBarDate": o["lastBarDate"],
           "stale": False, "calibration": {"status": "withheld", "reason": "see /api/calibration"}}
opx = {k: op[k] for k in ("ticker", "model", "exercise_style", "assumptions", "inputs", "call", "put")}
opx["scenarios"] = "[ 5 rows: {stock_change_percent, scenario_spot, call{...}, put{...}} ]"
J = lambda x: json.dumps(x, indent=2)

doc = f"""# QuantLens HTTP API

Base URL `http://localhost:5000` (Express). JSON in, JSON out. Errors: `{{"error": "message"}}` with 4xx for bad
input and 502/503 when an upstream service is unavailable. CORS allows `http://localhost:5173`.
All numbers come from the analytics service (Python) or deterministic server code; the LLM only interprets.
Rates are decimals (`0.05` = 5%). Tickers: `RELIANCE.NS`, `^NSEI`. A reusable client lives in `client/src/api.js`.
Example payloads below are real engine output on the offline fixture data (`scripts/gen_api_doc.py`).

## Conventions (also returned inside responses)

* `T = days/365` (calendar) while volatility is annualised with `sqrt(252)`: a deliberate, documented mixed convention.
* Theta is per calendar day. `vega` is per 1.00 volatility; `vega_per_vol_point` is per one point. `rho` per 1.00 rate.
* Volatility is historical (last 126 sessions) unless supplied. It is not implied volatility.
* The 0-100 outlook score is an indicator-alignment heuristic, **not a probability** (`docs/CONFIDENCE_RULE.md`).
* `stale: true`: price data came from cache after a fetch failure.

## Health
`GET /api/health` -> `{{"ok": true, "service": "stock-helper-api", "status": "ok|degraded", "express": {{"ok": true}},
"analytics": {{"ok": true}}, "llm": {{"configured": true, "model": "..."}}, "time": "..."}}`.
`status` is `degraded` when Flask is unreachable. `GET /api/analytics-health` proxies Flask `/health`.

## Market data and indicators

### `GET /api/stock/:ticker?range=6mo`  and  `GET /api/prices/:ticker?range=1y`
yfinance period in `range`; optional `as_of=YYYY-MM-DD`.
`{{"ticker", "lastClose", "count", "stale", "history": [{{"date","open","high","low","close","volume"}}]}}`

### `GET /api/trend/:ticker[?as_of=]`
```json
{J(trend)}
```
(plus `ticker`, `barsUsed`, `asOf`, `stale`). `hv20` = 20-session annualised historical volatility.

### `GET /api/outlook/:ticker[?as_of=]`
Label, 0-100 alignment score and separate uncertainty components. `calibratedProbability` is added **only** if
`results/calibration.json` allows it (see `docs/STATUS.md`); otherwise `calibration.status` is `withheld`.
```json
{J(outlook)}
```

### `GET /api/options/:ticker?strike=&days=&rate=[&volatility=&dividend_yield=&as_of=&mc=1]`
```json
{J(opx)}
```
Leg blocks hold `price, delta, gamma, vega, vega_per_vol_point, theta_per_day, rho, rho_per_rate_point`.
`mc=1` adds a seeded antithetic Monte Carlo cross-check with its standard error.

### `GET /api/market-risk/:ticker?benchmark=^NSEI[&as_of=]`
`metrics`: `beta, correlation, stockVolatility, benchmarkVolatility, volatilityRatio, stock_ret_20d, bench_ret_20d,
relative_20d, relative_60d, direction20d (agree|disagree)`; plus `benchmarkTrend`, `benchmarkOutlook`.

### `GET /api/fundamentals/:ticker`
Each metric is `{{"value","available","source","asOf"}}`; unavailable ones are `null` with a `warnings` entry.
Latest snapshot only (`pointInTime: false`); `as_of` is rejected.

### `GET /api/news/:ticker?days=14&limit=10[&as_of=]`
Dated articles filtered by `published_at <= decision time` (bare date = NSE close). Headline + snippet only.
Article fields: `id, title, url, source, published_at, retrieved_at, excerpt, text, time_precision`.

### `GET /api/options-chain/:ticker`
Best-effort market options summary (put-call ratios, open interest, ATM implied volatility solved from the market
price). `{{"available": false, "reason": "..."}}` when no option data exists. Never fabricated.

## Analysis

### `POST /api/report`  (main endpoint)
Body `{{"ticker","strike","days","rate"}}` + optional `marketTicker, volatility, dividendYield, quantity, asOf, includeNews, fresh`.
```
{{ "reportId", "inputs", "assumptions",
  "quant": {{"indicators","options","riskScenario","marketRisk","fundamentals"}},
  "outlook": {{"stock": {{label, score, ...}}, "market": {{...}}}},
  "overallStatus": "complete | partial | failed",
  "agents": [ /* technical, options, riskScenario, marketRisk, fundamental, news */
    {{"agentName","status": "completed|partial|failed|skipped","findings": ["display strings"],"metrics": {{}},"warnings": [],
      "claims": [{{"id":"technical.c1","text":"...","stance":"bullish|bearish|neutral|risk",
                  "evidence":[{{"type":"metric|article|scenario","ref":"technical.metrics.rsi"}}]}}]}} ],
  "conflicts": [{{"id","severity":"low|medium|high","agents":[],"description","evidence":[],"claimIds":[]}}],
  "synthesis": {{"mode":"llm|fallback","fallbackReason","overall":{{"text","claimIds"}},"supporting":[],"opposing":[],
                "conflicts":[],"limitations":[],"checks":{{"fidelity":{{"ok","unsupported"}},"claimIds":{{"ok","invalid","uncited"}}}},"attempts"}},
  "uncertainty": {{"dataCompleteness","dataRecencyDays","indicatorAgreement","conflictCount",
                  "agentCoverage":{{"completed","total","notCompleted"}},"newsRecencyDays"}},
  "evidence": [{{"claimId","agent","text","stance","evidence":[{{"type","ref","value"}}]}}],
  "meta": {{"modelVersion","promptVersion":{{"synthesis","events"}},"latencyMs","mode","generatedAt","stale"}} }}
```
Reports are persisted (last 50) and cached 60 s per input set. Disagreements stay visible in `conflicts` and
`synthesis.conflicts`. If one agent fails the rest are still returned (`overallStatus: "partial"`).

### `POST /api/agents/run`  (legacy shape)
Same body -> `{{"overallStatus","agents": [six agents + deterministic "synthesis" entry],"conflicts","reportId"}}`.

### `POST /api/explain`
Body `{{"ticker","strike","days","rate"[,"marketTicker"]}}`. **Other client-supplied numbers (trend, options, analysis,
confidenceOutlook) are ignored**; the server recomputes everything.
-> `{{"ticker","explanation":{{"summary","outlook","mode"}},"synthesisMode","reportId"}}`.

### `POST /api/analyze`
Legacy combined call -> `{{"ticker","analysis","aiStatus":"completed|fallback","explanation","aiError","reportId"}}`.

## Reports, watchlist, research results
| Route | Purpose |
|---|---|
| `GET /api/reports`, `GET /api/reports/:id` | list / load persisted reports |
| `GET /api/evidence/:reportId` | claims with resolved evidence values, conflicts, synthesis checks |
| `GET /api/watchlist`, `POST /api/watchlist {{"ticker"}}`, `DELETE /api/watchlist/:ticker` | JSON-file watchlist |
| `GET /api/backtest/summary` | `results/scores_*.json`; `available:false` if none; carries a "not evidence of predictive skill" disclaimer |
| `GET /api/calibration` | calibration mapping, held-out Brier vs base rate, `exposeCalibratedProbability`, reason |

## Flask analytics service (internal, 127.0.0.1:5001)
`/health /prices /trend /outlook /marketrisk /options /impliedvol /fundamentals /news /optionschain`; most take `as_of`.
"""
(R / "docs" / "API.md").write_text(doc, encoding="utf-8")
print("docs/API.md written", len(doc))
