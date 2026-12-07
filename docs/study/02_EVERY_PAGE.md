# 02 Every page, every number

Who this is for: a student who must explain what each screen of QuantLens shows and where each number comes from.
Terms (SMA, RSI, Delta and so on) are defined in `01_FINANCE_BASICS.md`.

Sources read for this file: `client/src/App.jsx`, `client/src/lib/*.js`, `client/src/components/**`,
`analytics/{app,indicators,confidence,marketrisk,blackscholes,fundamentals}.py`, `server/agents/*.js`,
`server/orchestrator/conflicts.js`, `server/lib/results.js`. Example values come from the recorded
RELIANCE.NS responses in `client/test/fixtures/` (stock_trend, options, agents_run, bench_trend, stock_outlook).
I did not run the live app for this file.

## The one rule behind every page

**Python calculates; the browser only formats.** The files `client/src/lib/*Model.js` say this in their headers:
they only format values, compare a value with the server's own thresholds, or compute drawing positions.
The AI (Gemini) never produces a number that is shown as a result.

## What one Analyze click loads (`client/src/App.jsx`)

| Call | Used for |
|---|---|
| `GET /api/stock/:ticker` | price history (Open/High/Low/Close/Volume rows), last close |
| `GET /api/trend/:ticker` and `/api/trend/:benchmark` | indicators for the stock and the benchmark |
| `GET /api/outlook/:ticker` and `/api/outlook/:benchmark` | Confidence Outlook label, score, votes |
| `GET /api/options/:ticker?strike&days&rate` | option prices, Greeks, scenarios |
| `POST /api/agents/run` | the six agents plus conflicts |
| `POST /api/explain` | the written summary and its `mode` ("llm" or "fallback") |
| `GET /api/backtest/summary`, `/api/calibration` | Methodology page only |

The UI sends the rate as a decimal (5% becomes 0.05, `percentToDecimal` in `client/src/api`).

## Badges and labels used across pages (`client/src/components/ui.jsx`)

| Badge text | Meaning | What triggers it |
|---|---|---|
| "Calculated · Python" | the numbers on this section were computed in Python | always on calculated sections |
| "AI interpretation · Gemini, validated" | text written by Gemini that passed the number check | `explanation.mode === "llm"`, or on News when the agent status is `completed` |
| "Rule-based summary" | text from a fixed template, no AI | `explanation.mode === "fallback"` or no explanation |
| "Numbers verified" | every figure in the AI text was found in the calculated inputs | shown only in "llm" mode (checked on the server in `server/lib/fidelity.js`) |
| "Preliminary" (Methodology) | the test results are on fewer than 200 cases | `summary.splits.test.preliminary` |
| Status chips Completed / Partial / Unavailable | agent result | agent `status` is completed / partial / failed |

Fixed provenance notes (Overview, `overviewModel.js` `PROVENANCE`): "Latest close, not a live quote" and
"Theoretical option values" (Black-Scholes, not market premiums). Footer limits (`agentsModel.js`
`FIXED_LIMITATIONS`): option values are theoretical and use historical volatility; prices are the latest close;
the alignment score is a heuristic, not a probability, not advice.

A small observation, not a conflict with a document: some pages carry their own section numbers
(for example "Confidence outlook 02", "Option prices 05", "Agent status 10", "Analysis summary 12" in
`Sections.jsx`, `ConfidenceOutlook.jsx`, `AgentStatus.jsx`, `AnalysisSummary.jsx`). They do not match the sidebar
numbers 01 to 10 in `client/src/lib/views.js`. Harmless, but do not quote the inner numbers as page numbers.

---

## The Confidence Outlook (used on Overview, Technical Analysis, Market Risk)

**Code:** `analytics/confidence.py` (`classify_outlook`), served by `GET /api/outlook/:ticker` in `analytics/app.py`
and passed through `results.applyCalibration` in Express.

**Three votes**, each bullish, bearish or neutral:

1. **Price vs SMA50**: above = bullish, below = bearish, equal = neutral.
2. **RSI(14)**: 55 or more = bullish, 45 or less = bearish, otherwise neutral. A value outside 0 to 100 casts no vote.
3. **MACD histogram**: positive = bullish, negative = bearish (if the histogram is missing, it uses MACD line vs signal line).

**How the 0 to 100 score is made** (B = bullish votes, R = bearish, N = neutral, n = votes cast):

- n below 2: label Neutral, score empty (none).
- B is 2 or more and B > R: label **Bullish**, raw = B / 3 x 100.
- R is 2 or more and R > B: label **Bearish**, raw = R / 3 x 100.
- Otherwise: label **Neutral**, raw = (N + 2 x min(B, R)) / 3 x 100.
- Score = raw rounded half up (floor(raw + 0.5)), kept within 0 to 100. The divisor is always 3, even if fewer votes exist.

**Worked examples** (the first is real):

| Votes | Label | Score | Why |
|---|---|---|---|
| RELIANCE.NS: price above SMA50 (bullish), RSI 54.11 (neutral), histogram -7.588 (bearish): B=1, R=1, N=1 | Neutral | **100** | (1 + 2x1)/3 x 100 = 100 |
| 3 bullish | Bullish | 100 | 3/3 |
| 2 bullish + 1 neutral | Bullish | 67 | 2/3 = 66.7, rounds to 67 |
| 0 bullish, 3 bearish... | Bearish | 100 | 3/3 |
| 0 bullish, 0 bearish, 3 neutral | Neutral | 100 | (3 + 0)/3 |

(Real RELIANCE vote inputs: `stock_trend.json`. The label and score are what `classify_outlook` returns for them; the
`stock_outlook.json` fixture is the recorded response. The other rows are my arithmetic from the code rule.)

**Why it is not a probability.** It is a count of how well three indicators line up with the label. It is not
fitted to outcomes. The project tested whether it behaves like a probability (`results/calibration.json`): on the
validation and test years the calibrated version did not beat a simple base-rate guess, so the server
withholds any probability (`exposeCalibratedProbability: false`). Details in `04_BENCHMARK_EXPLAINED.md`.

**Why RELIANCE can score 100 with a 1/1/1 split.** In the "otherwise" branch, a bullish vote and a bearish vote
are counted together as agreeing the label should be Neutral (the 2 x min(B,R) term), and the neutral vote
supports it directly. So three votes that point in three different directions are scored as full support for
"Neutral". The score is "how well the votes fit the label", not "how strong the signal is". That is why the screen says
"Indicator alignment score" and "Not a probability". The UI sentence for the split is built in
`outlookModel.js` (`voteSummary`). I checked this in code and by arithmetic. I did not find an input that makes the
rule itself ambiguous.

**Warnings from this part:** if one of `price`, `sma50`, `rsi`, `macdHistogram` is missing, the response carries
"Indicator 'X' is missing; the alignment score is lowered or withheld accordingly" (`confidence.py`
`missing_warnings`), and the UI shows a calm banner "X could not be computed. The score rests on N of 3 votes" or
"Only N of 3 votes are available, so no score is shown" (`missingBanner`).
The response also has an "uncertainty" block (data completeness, recency in days, indicator agreement,
missing indicators, conflict count) built by `build_uncertainty` in the same file.

---

## 01 Overview (`views/Overview.jsx`, `lib/overviewModel.js`)

**Question it answers:** "In one glance, where does this stock stand today, and can I trust this run?"

| Item on screen | API field | Computed by | Formula or rule |
|---|---|---|---|
| Headline "RELIANCE.NS is Neutral, while the market leans Bullish." | `stockOutlook.label`, `marketOutlook.label` | `headline()`; labels from `confidence.py` | wording only |
| Date badge | `trend.lastBarDate` | `dateBadge()` | date of last session (2026-12-04 in the fixture) |
| Orb score and label, three vote chips | `stockOutlook.score`, `.label`, `.signals[]` | `orb()`, `orbChips()`; score by `confidence.py` | see Confidence Outlook above |
| "Latest close" and "x% above/below SMA50" | `trend.price`, `trend.sma50` | `priceCard()`; `indicators.py` | (price - SMA50)/SMA50. Fixture: 1,341.60 vs 1,264.61 = 6.09% above (my arithmetic) |
| Line chart of closes plus dashed SMA50 | `stock.history[].close` (last 120), `trend.sma50` | `sparkChart()` | drawing positions only |
| Tiles SMA(50), RSI(14), MACD, Histogram | `trend.sma50`, `.rsi`, `.macd`, `.macdHistogram` | `indicators.py` | see file 01. Fixture: 1,264.61, 54.1, 25.41, -7.59 |
| Agent check: "x of 6 agents ran", conflicts, Bullish / Bearish / Risk counts | `agentResults.agents[]`, `agentResults.conflicts`, synthesis `metrics.bullishSignals / bearishSignals / riskSignals` | `agentCheck()`; counts by `server/agents/synthesisAgent.js` | counts the stance of every agent claim. Fixture: 4, 3, 5 and 0 conflicts |
| Agent status list (6 rows) | each agent's `status` | `agentList()` | Completed / Partial / Unavailable |
| Call price by shock bars | `options.scenarios[].call.price` at -10, -5, 0, +5, +10 % | `shockBars()`; `analytics/blackscholes.py` repriced at shocked spot | Fixture call: 2.69, 12.44, 37.03, 79.55, 135.91 |
| Market outlook card (benchmark) | `marketOutlook`, `marketTrend` | `marketCard()` | same Confidence Outlook on ^NSEI. Fixture: Bullish 67 |
| Notes and warnings | provenance notes, `explanation.mode`, each agent's `warnings[]` | `notes()` | first six shown, rest counted as "more" |
| Recent sessions | `stock.history` last rows | `sessionRows()` | Open, High, Low, Close, Volume |
| Control bar: "N of 6 agents ran", "N conflicts", "Latest close ..., not a live quote", "Rate is an assumption, sent as X" | agents result; the rate you typed | `TopBar.jsx`, `assumptionSummary()` in `lib/format.js` | the rate text shows exactly what is sent (for example 5% sent as 0.05) |

Note: the "signal counts" are about agent claims, not the three outlook votes. The technical agent labels RSI
between 30 and 70 as "neutral" and above 70 or below 30 as "risk" (`technicalAgent.js`), which is a different rule
from the 55/45 rule in the outlook. Both are in code; they answer different questions.

---

## 02 Technical Analysis (`ConfidenceOutlook`, `Underlying`, `TechnicalDetail` in `Sections.jsx`)

**Question:** "What does the price history say about trend, momentum and stretch?"

| Item | API field | Computed in | Formula |
|---|---|---|---|
| Stock and Benchmark outlook cards, three votes | `outlook.signals`, `trend` | `confidence.py` | see above |
| Latest close, SMA50, RSI(14), MACD, Signal, Histogram | `trend.*` | `analytics/indicators.py` (`pandas_ta`) | SMA50 = mean of 50 closes; RSI14 Wilder; MACD 12/26/9 with SMA-seeded EMA; histogram = MACD - signal |
| Price chart (120 sessions) with SMA50 line | `stock.history`, `trend.sma50` | `priceChart()` | drawing only |
| Last 5 sessions table | `stock.history` | `lastSessions()` | raw OHLCV |
| Bollinger %B marker, lower / upper | `trend.bollinger.percentB, lower, upper` | `indicators.py` | 20-period SMA +/- 2 population standard deviations; %B = (price - lower)/(upper - lower). Fixture 0.36 |
| 20-session range (support, resistance) and the sentence "Support is 3.5% below the close; resistance is 4.5% above" | `trend.supportResistance` | `indicators.py` | lowest Low / highest High of the last 20 sessions; distance = (price - support)/price and (resistance - price)/price. The page's marker position is a drawing value |
| Volume ratio (x) | `trend.volume.ratio` | `indicators.py` | latest volume / mean of last 20 sessions. Fixture 0.99. Bands: above 1.2 "above average", below 0.8 "below average" |
| Momentum 5 and 10 sessions (%) | `trend.momentum.roc5, roc10` (fractions) | `indicators.py`; shown x100 | (price - price N sessions ago)/price N sessions ago. Fixture -3.0% and -2.5% |
| (not shown in UI but in the response) classic pivots, `hv20` | `trend.supportResistance.pivot`, `trend.hv20` | `indicators.py` | hv20 = annualised 20-session volatility, fixture 0.164 |

Other warnings on this page: stale data (see "Warnings" at the end) and the missing-indicator banner. Fewer than 50
sessions of history means indicators cannot be computed (`MIN_BARS` 50 in `indicators.py`).

---

## 03 Options Analysis (`OptionsSection`)

**Question:** "What would the model say these options are worth, and how do they react to changes?"

Source: `GET /api/options/:ticker` -> Flask `/options` in `analytics/app.py` -> `analytics/blackscholes.py`.

| Item | API field | Formula / rule | Fixture value |
|---|---|---|---|
| Price (Rs) call / put | `call.price`, `put.price` | Black-Scholes (file 01 section 4) | 37.03 / 39.89 |
| Delta | `*.delta` | N(d1) for the call; N(d1) - 1 for the put | 0.502 / -0.498 |
| Gamma | `*.gamma` | same for call and put | 0.0041 |
| Vega per 1.00 volatility | `*.vega` | price change if volatility rose by 1.00 (100 points) | 153.44 |
| Vega per volatility point | `*.vega_per_vol_point` | vega / 100 | 1.534 |
| Theta per day (Rs) | `*.theta_per_day` | annual theta / 365 (calendar day) | -0.727 / -0.543 |
| Rho per 1 point of rate | `*.rho_per_rate_point` | rho / 100 | 0.524 / -0.581 |
| Inputs: spot, strike, days, volatility used (and its source), risk-free rate | `inputs.spot, strike`; `assumptions.days_to_expiry, volatility, volatility_source`; the rate you typed | spot = latest close; strike and days typed by you; volatility = 126-session historical volatility (`HV_WINDOW_SESSIONS`); rate is your assumption | 1,341.60; 1,350; 30; 25.03%; 5% |
| Chips "Call: out of the money", "Put: in the money" | `inputs.spot`, strike | `moneyness()`: call is ITM when spot > strike | OTM / ITM |

Conventions (from `options.json` `assumptions` and `blackscholes.py`): T = days/365; volatility annualised with
sqrt(252); dividend yield 0; European exercise; inputs checked to be positive. These are theoretical values. They do
not use a market option quote, and the volatility is historical, not implied.
A Monte Carlo price (100,000 simulated paths, seed fixed, antithetic variates) exists in `analytics/montecarlo.py` as a
cross-check; the UI pages I read do not display it. I did not check whether any other view shows it.

---

## 04 Scenario Analysis (`ScenariosSection`)

**Question:** "If the stock jumps or falls, what happens to my option, and where do I break even?"

| Item | API field | Formula | Fixture |
|---|---|---|---|
| Repriced options table (shock, scenario price, call, put) | `options.scenarios[]` (`stock_change_percent`, `scenario_spot`, `call.price`, `put.price`) | `SCENARIO_CHANGES` -10, -5, 0, +5, +10 % in `analytics/app.py`; Black-Scholes at the shocked spot, same volatility and days | at -10%: 2.69 and 139.72; at +10%: 135.91 and 4.62 |
| Profit/loss for the largest down and up move, with % | riskScenario agent `metrics.callPnlDown`, `callPnlDownPct`, `putPnlUp`... | `riskScenarioAgent.js`: (scenario premium - entry premium) x quantity; percent = P&L / entry premium | call -34.34 (-92.7%) at -10%; +98.88 (+267.0%) at +10% |
| Call and put breakeven and % from spot | `metrics.callBreakeven`, `callBreakevenMovePct`, `putBreakeven`, `putBreakevenMovePct` | call = strike + call premium; put = strike - put premium | 1,387.03 (+3.39%); 1,310.11 (-2.35%) |
| Maximum loss (call, put) | `metrics.entryCallPremium`, `entryPutPremium` | the premium paid | 37.03; 39.89 |
| Payoff chart at expiry | `inputs.strike`, `call.price`, `put.price`, spot | max(S-K,0) - premium (call); max(K-S,0) - premium (put) | drawing from straight lines |

Important caveat visible in code: the "entry premium" is the model's own base-case price (Black-Scholes), not a price
you could actually pay in the market. The percentages (for example +267%) are therefore model-relative.

---

## 05 Market Risk (`MarketRiskSection`)

**Question:** "How does this stock move compared with the market, and do they agree right now?"

Source: Flask `/marketrisk` -> `analytics/marketrisk.py`, wrapped by `server/agents/marketRiskAgent.js`.
Window = the last 60 daily simple returns (`windowSessions`).

| Item | `metrics` field | Formula | Fixture |
|---|---|---|---|
| Beta | `beta` | covariance(stock, benchmark) / variance(benchmark) | 1.14 |
| Correlation, "60 sessions" | `correlation`, `windowSessions` | Pearson correlation of the two return series | 0.58 |
| Volatility ratio (x) | `volatilityRatio` | stock volatility / benchmark volatility | 1.98 |
| Annualised volatility bars | `stockVolatility`, `benchmarkVolatility` | std of the 60 returns x sqrt(252) | 31.5% and 15.9% |
| Relative return 20 and 60 sessions (points) | `relative20d`, `relative60d` | stock return minus benchmark return over the period | -4.9 and -6.1 points |
| Direction agreement chip (Agree / Disagree / Not available) | `direction20d` | compares the sign of the 20-session returns | "agree" in the fixture |
| Sentence "Stock outlook is X. Benchmark outlook is Y." | stock label from `stockOutlook`; `benchmarkOutlookLabel` | wording | Neutral; Bullish |
| "Over 20 sessions the stock returned x% and the benchmark y%" | `stockReturn20d`, `benchmarkReturn20d` | 20-session simple return | +2.3% and +7.3% |

Note on the fixture: the stock return is positive and the benchmark return is positive, so direction is "agree",
even though the outlook labels differ (Neutral vs Bullish). Direction (returns) and outlook (indicator votes) are
different things; the conflict rule on outlooks is in "Conflicts" below.
Window 60 here is different from the 126-session window used for option volatility. Both are in code.

---

## 06 Fundamentals (`FundamentalsSection`)

**Question:** "Is the business itself healthy and fairly priced, judged by simple generic bands?"

Source: Flask `/fundamentals` -> `analytics/fundamentals.py` (a yfinance **latest snapshot**, not historical),
read by `server/agents/fundamentalAgent.js`. Rows are shown only if the value exists.

| Row | Field | Formula | Bands (server rules) | Fixture value -> band |
|---|---|---|---|---|
| P/E (x) | `pe` | price / earnings per share | Low below 15, High above 30 | 22.1 -> Moderate |
| P/B (x) | `pb` | price / book value per share | Low below 1.5, High above 4 | 1.92 -> Moderate |
| Return on equity | `roe` | net income / equity | Low below 0.08, High 0.15 or more | 8.9% -> Moderate |
| Return on capital employed | `roce` | EBIT / (total assets - current liabilities) | same | 9.0% -> Moderate |
| Debt to equity | `debtToEquity` | total debt / equity | Low below 0.5, High above 1.5 | 0.44 -> Low |
| Net margin | `netMargin` | net income / revenue | Low below 5%, High 15% or more | 7.6% -> Moderate |
| Revenue growth, Earnings growth | `revenueGrowth`, `earningsGrowth` | year-over-year change | Low below 0, High 10% or more | 9.6% -> Moderate; 16.0% -> High |
| Free-cash-flow trend | `fcfTrend` | trend over annual values | "rising" -> "Improving", "falling" -> "Declining", "flat" -> "Stable" | Improving |

The band names on screen are Low, Moderate, High. For ratios like ROE a "High" band means a larger number, not
"good" (the page footer says "A band describes size, not quality"). Thresholds are generic and not sector-adjusted.

Fixture run: the agent summary line is "Valuation moderate; profitability moderate; leverage low; growth moderate"
(`assessment`). The same fixture also carries `fundamentalStrength: "strong"` in the agent metrics. I read both and
did not reconcile how "strong" is derived from the vote counts beyond the rules in `fundamentalAgent.js`.

Warnings: "X unavailable: reason" for a missing ratio and "freeCashFlowTrend unavailable: fewer than two annual
free-cash-flow values" (`fundamentals.py`); "No fundamental metric was available" if everything is missing.

---

## 07 News & Evidence (`NewsSection`, `ConflictsSection`)

**Question:** "What recent events could matter, and are they backed by actual article text?"

Source: Flask `/news` -> `analytics/news_retrieval.py` (Google News RSS, with yfinance news as a second source), then
`server/agents/newsAgent.js` asks Gemini to extract events and **checks each event's quoted excerpt appears word for
word in the article text**.

| Item | Field | Meaning |
|---|---|---|
| Articles retrieved | `metrics.articlesRetrieved` | number of articles found |
| Events validated | `metrics.eventsValidated` | events whose excerpt is found in the article (`reviewStatus` "auto_verified") |
| Events unsupported | `metrics.eventsUnsupported` | events Gemini proposed but the check rejected; dropped, never shown as fact |
| Validated event list | `events[]` with `event_type`, `excerpt` | shows the type and the quoted evidence |
| Retrieved articles | `articles[]` (`title`, `excerpt`, `source`, `published_at`, `url`) | links open in a new tab; only http(s) links are used |
| Conflicts block | `agentResults.conflicts[]` | see below |

Partial state: if the AI step is unavailable the agent status is "partial", the page says "News analytics is
unavailable. The rest of the report is unaffected", the articles are still listed and the event counts show a dash.
In the recorded `agents_run.json` the news agent status is `partial`; I did not re-run it to see why.

Warnings (`newsAgent.js`): "N extracted event(s) excluded: excerpt not verbatim in the article text";
"No validated company events were found in the retrieved articles". Retrieval failures come as
"google_news_rss failed: ..." or "yfinance news failed: ..." (`news_retrieval.py`).

**Conflict checker** (`server/orchestrator/conflicts.js`; rules only, no AI). Each conflict has an id, severity,
the agents involved and a description:

| Id | Severity | Trigger |
|---|---|---|
| `trend_bullish_vs_rsi_overbought` | medium | outlook Bullish but RSI above 70 |
| `trend_bearish_vs_rsi_oversold` | medium | outlook Bearish but RSI below 30 |
| `stock_vs_benchmark_direction` | medium | 20-session direction disagrees, or the outlooks are opposite |
| `technical_bullish_vs_negative_events` | high if 2 or more negative events, else medium | Bullish outlook with negative validated events |
| `technical_bearish_vs_positive_events` | low | Bearish outlook with positive validated events |
| `bullish_trend_vs_high_volatility` | medium | Bullish and volatility above 0.35 or volatility ratio above 1.5 |
| `bullish_trend_vs_large_downside_premium_risk` | medium | Bullish and call loss at the largest down shock of -50% or worse |
| `fundamentals_weak_vs_technicals_strong` | medium | weak fundamentals vs Bullish |
| `fundamentals_strong_vs_technicals_weak` | low | strong fundamentals vs Bearish |

In the fixture there were 0 conflicts. RELIANCE has volatility ratio 1.98, which is above the 1.5 threshold, but the
outlook is Neutral, not Bullish, so that rule does not fire (my reading of the rule list above; I did not run the
checker on it).

---

## 08 Agent Findings (`AgentStatus`)

**Question:** "What did each of the six agents find, and did any fail?"

Each row: agent title, id, status chip, one summary line (`agentLine()` in `agentsModel.js`), counts "N findings, N
warnings", and an expandable list of findings, warnings and the names of the metrics reported. Every agent returns the same
shape: `{agentName, status, findings[], metrics, warnings[], claims[]}` (details in `03_ARCHITECTURE_AND_DATA_FLOW.md`).

| Agent | One-line summary built from | Findings come from |
|---|---|---|
| Technical | price vs SMA50 %, RSI, MACD histogram | `technicalAgent.js` rules (RSI above 70 or below 30 counts as a risk claim) |
| Options | moneyness and volatility used | `optionsAgent.js` |
| Risk scenario | "Premium is the maximum loss; breakevens +x% (call) and -y% (put)" | `riskScenarioAgent.js` |
| Market risk | beta and the benchmark vs stock outlook | `marketRiskAgent.js` |
| Fundamental | valuation / profitability / leverage / growth bands | `fundamentalAgent.js` |
| News | articles retrieved, events validated, unsupported | `newsAgent.js` |

If an agent throws or exceeds the 90-second limit it becomes status "failed" with the text "This agent could not run.
The other agents are unaffected." Common warning: "Price data is stale (served from cache after a fetch failure)"
(technical, options, marketRisk agents). The options agent also carries the price-source note "Latest available closing
price; not necessarily a live quote."

---

## 09 Synthesis (`AnalysisSummary`)

**Question:** "Give me a structured summary, and tell me whether an AI wrote it."

Source: `POST /api/explain` -> `server/orchestrator/synthesizer.js`; the response is `{summary, outlook, mode}` where
`mode` comes from `synthesis.mode`.

| Item | Field | Meaning |
|---|---|---|
| "Writing the AI interpretation..." | request still running | pending state |
| AI badge + "Numbers verified: every figure matches the calculated values" | `explanation.mode === "llm"` | Gemini's text passed the two checks (every number appears in the inputs within rounding; every statement cites a valid claim id) |
| Rule-based badge + "Numbers verified: not applicable, no AI text" + "The AI step was not available; a rule-based summary is shown." | `mode === "fallback"` | no key, no usable agents, API error or timeout, or the text failed validation twice; the template is used |
| "AI overview" row | `explanation.summary` | shown only in llm mode |
| Rows Trend and momentum / Options / Scenarios / Market risk / Fundamentals / News | built in `summaryRows()` from the agents' own metrics | plain sentences filled with server numbers; no AI |
| Limitations (collapsed) | fixed limits plus every distinct agent warning plus the AI outlook text | `limitations()` |

Python calculated the numbers; Gemini only rewrites them in words, and the server checks that no new number was
added.

---

## 10 Methodology (`EvidencePage`)

**Question:** "How was this tested, and what did the tests show?" It fetches `/api/backtest/summary` and
`/api/calibration` (both read from `results/`) plus `client/src/data/protocol.json` (a snapshot of
`results/FROZEN.json` and `evaluation/config.json` plus the contamination note).

| Item | Source | Meaning |
|---|---|---|
| Three tiles Development, Validation, Test with years | `protocol.splits` | dev 2022-2023, val 2024, test 2025 (`evaluation/config.json`) |
| NSE stocks; LLM-system subsample size and seed | `protocol.tickers.length`; `summary.splits.test.systems.S1.n_cases`, `protocol.llmSubsample.seed` | 9 stocks; 120 cases, seed 20260101 |
| "Protocol frozen <date>" and contamination note | `protocol.frozenAt`, `.statement`, `.contaminationNote` | see file 04 for what is and is not proven |
| Results table: system, score (accuracy on the 2025 test split), comparison, difference with 95% CI | `summary.splits.test.systems[*].accuracy`, `paired[*].accuracy` | rows S0 (matched), S0m, S1, S3q, S4-B |
| Chart "S1 against matched S0" | `paired["S0->S1"].accuracy` (delta, ci_low, ci_high) | one dot with an interval; the note "The validation split reverses this result" appears when the sign differs on validation |
| "Preliminary" chip | `summary.splits.test.preliminary` | fewer than 200 cases |
| Notes from the scorer | `summary.splits.test.notes` | warnings written by `evaluation/score.py` |
| Findings cards | built in `findings()` from Brier scores and fidelity | LLM probabilities worse than base rate; alignment score did not beat base rate; fidelity errors |
| "Not yet run" list | `notRun()` | S4-B remainder, S4-C test, repeats, evidence judge, forward test (S2, S3, S4-A) |

The numbers on this page are read from `results/scores_*.json`. See `04_BENCHMARK_EXPLAINED.md` for them with
plain-English readings and the caveats the page itself does not state (for example, the always-Neutral baseline).

---

## Warnings and what triggers each (summary)

| Warning text (shortened) | Where it comes from | Trigger |
|---|---|---|
| "Latest close, not a live quote" | `overviewModel.js` PROVENANCE; `price_source` in `/options` | always |
| "Theoretical option values" | `overviewModel.js` | always |
| "AI summary not available" | `overviewModel.js` `notes()` | `explanation.mode` is "fallback" |
| "Price data is stale (served from cache after a fetch failure)" | technical, options, marketRisk agents; `analytics/data.py` | the live fetch failed and an old cached copy was served |
| "Indicator 'X' is missing; the alignment score is lowered or withheld" | `confidence.py` | price, sma50, rsi or macdHistogram missing |
| "No usable technical indicators were returned" | `technicalAgent.js` | no indicator data |
| "No usable market-risk metrics were returned" | `marketRiskAgent.js` | no market-risk data |
| "X unavailable: reason" | `fundamentals.py` | yfinance lacks that statement line |
| "N extracted event(s) excluded: excerpt not verbatim in the article text" | `newsAgent.js` | Gemini event excerpt not found in the article |
| "No validated company events were found" | `newsAgent.js` | no validated events |
| "google_news_rss failed" / "yfinance news failed" | `news_retrieval.py` | a news source failed |
| "News analytics is unavailable" (banner) | `NewsSection.jsx` | news agent status not "completed" |
| Agent status "Unavailable" | `agentsModel.js` | agent failed, or timed out (90 s) |

Errors shown to the user are scrubbed of raw provider text (`client/src/lib/safeError.js`; server side in
`server/lib/llmErrors`-style handling that I did not fully read).

## What I did not verify

- I did not run the live app, so none of the fixture values were re-fetched.
- I did not read `analytics/optionschain.py` or the `/optionschain` and `/impliedvol` routes in detail. They are not part of the ten pages' main displays.
- I did not trace how `/api/analyze` and `/api/report` are used by the ten views; the current client calls `/api/agents/run` and `/api/explain` (see `App.jsx`). Route details are in file 03.
