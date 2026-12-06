# QuantLens handoff

Written 2026-12-06 for an assistant who has not seen this repo or session. Repo root: `Downloads/Prot-main (1)/Prot-main` (git, branch with commits up to `408420e`). Authoritative scope: `SCOPE.md`, Synopsis and Report PDFs. **These three files currently live in a different folder** (`OneDrive/Desktop/minor/minor-project/docs/`: `SCOPE.md`, `QuantLens_Report 3.pdf`, `Synopsis (1).pdf`) and are not in this repo. Copy them into `docs/` here.
Anything marked **unknown** was not checked. All research numbers are **preliminary**.

## 1. File inventory

```
package.json, Makefile        root scripts: setup, dev:all, test
.env.example                  template for server/.env (real server/.env holds the Gemini key; git-ignored)
README.md                     run instructions, features
PROGRESS.md, PROJECT_CONTEXT.md, RESEARCH.md   older project notes (partly stale; RESEARCH.md audits the repo)
scripts/dev-all.js            starts Flask, Express, Vite together
scripts/setup.js              creates .venv, installs Python and npm deps, copies .env
scripts/test-all.js           runs pytest (analytics, evaluation) and node --test (server, evaluation)
scripts/lib.js                finds the Python executable
scripts/gen_api_doc.py        regenerates docs/API.md from fixtures
analytics/                    Flask quant service (port 5001) + research data scripts
  app.py                      all Flask routes
  data.py                     yfinance access, as-of truncation, thread-safe cache, stale fallback
  blackscholes.py             BS(M) price, Delta, Gamma, Vega, Theta, Rho, implied-vol solver
  montecarlo.py               seeded antithetic Monte Carlo pricer
  historical_volatility.py    annualised historical volatility (sqrt 252)
  indicators.py               SMA, RSI, MACD, Bollinger, volume, support/resistance, momentum, hv20
  get_trend.py                calculate_trend(ticker, as_of) wrapper
  confidence.py               Confidence Outlook label/score + uncertainty block
  marketrisk.py               stock vs benchmark beta, correlation, relative performance
  fundamentals.py             fundamental metrics with {value, available, source, asOf}
  news_retrieval.py           ChromaDB news store, Google RSS / yfinance fetchers, as-of retrieval
  optionschain.py             best-effort option-chain summary (put-call ratio, OI, solved IV)
  requirements.txt, pytest.ini
  tests/                      conftest.py + 11 test files (app, blackscholes, confidence, data, fundamentals, greeks, historical_volatility, implied_vol, indicators, montecarlo, news, optionschain) + fixtures/ (two CSVs)
  tools/make_node_fixtures.py regenerates server/test/fixtures from the real engine
  download_historical.py, validate_historical.py, prepare_dataset.py, calculate_returns.py,
  generate_volatility_dataset.py, generate_forward_outcomes.py, generate_risk_labels.py,
  build_research_dataset.py, create_splits.py   older research-dataset pipeline (daily overlapping cases, 2020-2025)
  run_s0_baseline.py, validate_s0_data.py, explore.py   legacy S0 momentum baseline and checks
  data/historical/            downloaded OHLCV CSVs (git-ignored, regenerable)
server/                       Express API (port 5000)
  index.js, app.js, config.js launcher, routes, central config (URLs, timeouts, retries, model)
  ai.js                       legacy S1 pilot call only (used by benchmark/runS1.js)
  lib/analytics.js            client for Flask (timeouts, retries)
  lib/llm.js                  lazy Gemini wrapper: JSON schema, truncation retry, 429 delay, disk cache, rate gate
  lib/resilience.js           withTimeout, retry/backoff, transient-error test
  lib/agentResult.js          agent contract helpers, ClaimBuilder
  lib/fidelity.js             numerical-fidelity checker
  lib/events.js               event extraction + verbatim-excerpt verification
  lib/validate.js             Ajv wrapper
  lib/reportStore.js, watchlist.js, results.js   file-backed reports, watchlist, results/ readers
  agents/                     technical, options, riskScenario, marketRisk, fundamental, news, synthesis(legacy tally)
  orchestrator/runAnalysis.js runs agents in isolation; conflicts.js; synthesizer.js; report.js
  prompts/                    synthesis.js, events.js, classify.js, judge.js (each has a VERSION string)
  schemas/agent.schema.json   agent output contract
  test/                       agents, app, conflicts, fidelity, llm, orchestrator, phase6, resilience, synthesizer tests + helpers.js + fixtures/ (4 JSON from real engine output)
  benchmark/runS1.js, testS1.js, results/   LEGACY 20-row S1 pilot (kept)
  evaluation/runBenchmark.js, plotBenchmark.py, results/   LEGACY benchmark and saved results (see Known issues)
client/                       React + Vite (design done separately by the student)
  src/App.jsx                 dashboard; src/api.js wrapper for every endpoint; src/App.css, index.css, main.jsx
evaluation/                   benchmark code
  config.json                 frozen protocol parameters
  common.py                   paths, hashing, decision-date generator
  make_cases.py               builds decision-time inputs through the real Flask routes with as_of
  labels.py, make_labels.py   outcome labels (run only after predictions)
  s0.py                       S0 (outlook rule) and S0m (momentum rule)
  systems.js                  S1, S2, S3, S3q, S4 variants (LLM classification head)
  run_systems.js              resumable runner for LLM systems
  freeze.py, frozen.py, lib/frozen.js   frozen-protocol creation and guard (Python and Node)
  runrecords.py               run-record I/O
  metrics.py                  all metrics + bootstrap
  score.py                    scores a split
  calibration.py              alignment-score calibration study
  evidence.js, evidence_metrics.py   automated judge, annotation CSV, evidence metrics
  forward_logger.js, forward_score.js/.py   forward test
  make_tables.py, reference_check.py, universe_liquidity.py
  lib/bundleAnalytics.js      serves stored bundles / snapshots to agents
  tests/ (pytest: metrics, protocol)  test/ (node: forward, runner)
results/                      FROZEN.json, cases/ (git-ignored), runs/, scores_*.json, labels_*.csv, thresholds, calibration.json/png, tables, README.md
docs/                         API.md, CONFIDENCE_RULE.md, NEWS_SOURCES.md, PLAN.md, STATUS.md, LIMITATIONS.md, TEST_RESULTS.md, REPORT_UPDATES.md, HANDOFF.md
data/reports/                 two persisted live reports (committed by accident of git add -A)
```

## 2. Scope vs reality (SCOPE.md Section 3)

| Item | Status | Where | Test |
|---|---|---|---|
| FR1-FR4 prices, SMA/RSI/MACD, log returns, volatility, BS call/put, Delta, Theta/day, 5 scenarios | built; validated against the Report's reference values (see s8) | `analytics/*.py` | `test_indicators`, `test_blackscholes`, `test_greeks`, `test_historical_volatility`, `test_app` |
| FR5 six agents, common contract | built | `server/agents/` | `agents.test.js`, `orchestrator.test.js` (T7, T8) |
| FR6 Confidence Outlook, stock and NIFTY | built, rule documented | `analytics/confidence.py`, `docs/CONFIDENCE_RULE.md` | `test_confidence.py` |
| FR7 Dashboard | built by student; only wiring changed by me | `client/` | none (build + eslint ran clean once) |
| FR8 dated news, vector retrieval | partial: store, as-of retrieval, event extraction built; historical news only day-precision headlines; MiniLM default embedding unverified live | `analytics/news_retrieval.py`, `server/lib/events.js` | `test_news.py`, `agents.test.js` (news) |
| FR9 fundamentals | built (live snapshot, not point-in-time) | `analytics/fundamentals.py` | `test_fundamentals.py` |
| FR10 synthesizer, conflict checker, retry, fallback | built | `server/orchestrator/`, `server/lib/resilience.js` | `synthesizer`, `conflicts`, `resilience` tests |
| FR11 backtest and S0-S4 runner | partial: built; test split complete for S0, S0m (n=432), S1, S3q (n=120); S4-B partial (n=75/120); S4-C validation only (n=40); S2, S3, S4-A forward-only, not run | `evaluation/` | `tests/test_protocol.py`, `test/runner.test.js` |
| FR12 Gamma, Vega, Rho | built | `blackscholes.py` | `test_greeks.py` |
| Extra: Bollinger, volume, momentum, support/resistance | built | `indicators.py` | `test_indicators.py` |
| Extra: Monte Carlo, implied vol | built | `montecarlo.py`, `blackscholes.py` | `test_montecarlo.py`, `test_implied_vol.py` |
| Extra: put-call ratio / open interest | built, degrades to `available:false`; not tried live (unknown whether NSE option data is returned) | `optionschain.py` | `test_optionschain.py` (mocked) |
| Extra: watchlist, evidence/history views (backend) | built backend; **UI for them not built** | `server/lib/watchlist.js`, `/api/evidence`, `/api/reports` | `phase6.test.js`, `app.test.js` |
| Uncertainty as separate quantities | partial: completeness, recency, agreement, conflict count, agent coverage reported; "strength of evidence" and a validated probability are not | `confidence.py`, `report.js` | `test_confidence`, `orchestrator.test.js` |
| Benchmark metrics: evidence support/coverage | **blocked** (judge code built, not run: Gemini daily quota; `RUN_REMAINING=no`) | `evaluation/evidence*.{js,py}` | `test_protocol.py` (metrics only) |
| Repeated LLM runs | **blocked** (runner supports `--repeats`; not run) | `run_systems.js` | none |
| Forward test | built, **no entries logged yet** | `forward_logger.js` | `forward.test.js` |
| Status documents mapping every Synopsis/Report claim | done: `docs/REPORT_UPDATES.md` rewritten from the PDFs (presentation not provided, so slides are not covered) | | |
| `docs/CODE_CONFIRMATIONS.md` (SCOPE s6) | done | `docs/CODE_CONFIRMATIONS.md` | |
| `docs/RESULTS_TABLES.md` (Tables 10.1/10.2 format) | done, from `results/scores_test.json` | `docs/RESULTS_TABLES.md` | |

## 3. Architecture and API

Browser (React, 5173) -> Express (5000) -> Flask (5001, yfinance, all numbers) and Gemini (only interpretation, via `server/lib/llm.js`). Express calls Flask directly through `server/lib/analytics.js` (no self-calls). `server/config.js` holds URLs (`PYTHON_URL`, default `http://127.0.0.1:5001`), timeouts, retries and `GEMINI_MODEL`. Gemini is lazy: no key = server still boots and synthesis falls back. The Gemini model actually used was **`gemini-3.5-flash-lite`** (set in `server/.env`); the code default and the Report say `gemini-3.1-flash-lite`.

**Express routes** (all JSON; ticker pattern `[A-Z0-9.^=-]{1,30}`):

| Route | Inputs | Output |
|---|---|---|
| GET `/api/health` | none | `ok, service, status (ok/degraded), express, analytics, llm{configured,model}, time` |
| GET `/api/analytics-health` | none | Flask health or 503 |
| GET `/api/stock/:ticker`, `/api/prices/:ticker` | `range`, `as_of` | `ticker,lastClose,count,history[],stale` |
| GET `/api/trend/:ticker` | `as_of` | indicator object (price, sma50, priceVsSma50, rsi, rsiSignal, macd, macdSignal, macdHistogram, macdMomentum, bollinger, volume, supportResistance, hv20, momentum, lastBarDate, barsUsed, stale) |
| GET `/api/outlook/:ticker` | `as_of` | `outlook{label,score,signals,...}, uncertainty, indicators`; `calibration{status:withheld}` (never `calibratedProbability` at present) |
| GET `/api/options/:ticker` | `strike,days,rate` required; `volatility, dividend_yield, as_of, mc` | model, assumptions (incl. time convention), inputs, call, put (price, delta, gamma, vega, vega_per_vol_point, theta_per_day, rho), 5 scenarios, optional Monte Carlo |
| GET `/api/market-risk/:ticker` | `benchmark, as_of` | `metrics` (beta, correlation, vols, relative returns, direction20d), benchmarkTrend, benchmarkOutlook |
| GET `/api/fundamentals/:ticker` | none | `metrics{name:{value,available,source,asOf}}, warnings, pointInTime:false` |
| GET `/api/news/:ticker` | `days, limit, as_of` | dated articles with `published_at`, `retrieved_at`, `excerpt` |
| GET `/api/options-chain/:ticker` | none | summary or `{available:false,reason}` |
| POST `/api/report` | `ticker,strike,days,rate` + optional `marketTicker, volatility, dividendYield, quantity, asOf, includeNews, fresh` | `reportId, inputs, assumptions, quant, outlook, overallStatus, agents[6], conflicts, synthesis, uncertainty, evidence, meta` |
| POST `/api/agents/run` | same | legacy: `overallStatus, agents[6 + synthesis tally], conflicts, reportId` |
| POST `/api/explain` | same; **other fields ignored** | `explanation{summary,outlook,mode}, synthesisMode, reportId` |
| POST `/api/analyze` | same | legacy `analysis, aiStatus, explanation, aiError, reportId` |
| GET `/api/reports`, `/api/reports/:id`, `/api/evidence/:reportId` | | stored reports (last 50, `data/reports/`), evidence with resolved values |
| GET/POST `/api/watchlist`, DELETE `/api/watchlist/:ticker` | `{ticker}` | `{tickers}` (`data/watchlist.json`) |
| GET `/api/backtest/summary`, `/api/calibration` | | read `results/` |

The Report's `POST /api/analysis/run` does **not** exist; the code has `POST /api/agents/run` (kept) and `POST /api/report`. Full examples: `docs/API.md`.
**Flask routes** (127.0.0.1:5001): `/health /prices /trend /outlook /marketrisk /options /impliedvol /fundamentals /news /optionschain`, most with `as_of`. Flask debug is off unless `FLASK_DEBUG=1`.

## 4. Agents

Contract (schema `server/schemas/agent.schema.json`): `{agentName, status (completed|partial|failed|skipped), findings: string[], metrics, warnings, claims:[{id, text, stance (bullish|bearish|neutral|risk), evidence:[{type: metric|article|scenario, ref}]}]}`. `findings` mirror `claims` text. Evidence refs look like `technical.metrics.rsi`, an article id, or a scenario percent. Each agent runs in isolation with a timeout (`orchestrator/runAnalysis.js`); a throw becomes a `failed` result. `riskScenario` runs after `options`.

| Agent | Input | Rules / output |
|---|---|---|
| technical | Flask `/outlook` | findings for price vs SMA50, RSI (>70 / <30), MACD histogram sign, Bollinger position, volume ratio (>1.2 / <0.8), 20-session support/resistance, 5/10-day momentum, outlook label+score |
| options | Flask `/options` | moneyness, call/put price, Delta, Gamma, Vega/vol point, Theta/day, scenario range, volatility source (historical, not implied) |
| riskScenario | options result | long call and long put premium P&L = (scenario premium - modelled entry premium) x quantity; worst/best, breakevens (strike +/- premium), delta-equivalent, gamma, vega, theta exposure. Entry premium is the **modelled** base price |
| marketRisk | Flask `/marketrisk` | beta and correlation (last 60 overlapping returns), 20/60-session relative return, volatility ratio, 20-session direction agree/disagree, benchmark outlook |
| fundamental | Flask `/fundamentals` | generic (not sector-adjusted) thresholds: P/E <15 low, >30 high; P/B 1.5/4; ROE/ROCE <8% weak, >=15% strong; D/E <0.5 low, >1.5 high; growth <0 weak, >=10% strong; FCF trend. `fundamentalStrength` strong/weak/mixed/unclear. Skipped when `asOf` is given. No LLM |
| news | Flask `/news` | LLM (`events-v1.0`, temperature 0) labels event type (earnings, acquisition, partnership, management_change, regulatory, lawsuit, product_launch, other), sentiment and a verbatim excerpt. Programmatic check that the excerpt is a substring (whitespace-normalised) of the article text; otherwise `unsupported` and excluded. Findings only from verified events. Without an LLM: status `partial`, no findings |

**Conflict checker** (`orchestrator/conflicts.js`, deterministic, thresholds exported): technical Bullish and RSI>70 (medium); Bearish and RSI<30 (medium); stock vs benchmark (20-session directions disagree, or opposite outlook labels) (medium); Bullish with >=1 negative validated event (medium, high if >=2); Bearish with positive event (low); Bullish with stock volatility >0.35 or ratio >1.5 (medium); Bullish with a long call losing >=50% of premium in the -10% scenario (medium); Bullish with fundamentals weak (medium); Bearish with fundamentals strong (low). Output `{id, severity, agents, description, evidence, claimIds}`. Rules do not fire for failed/skipped agents.

**Synthesizer** (`synthesis-v1.0`, `temperature 0`, JSON schema): input is only agent claims/metrics, conflicts and warnings (ids `w.<agent>.<n>`). Output `overall, supporting, opposing, conflicts, limitations`, each `{text, claimIds}`. Checks: every number in the text must appear in the input at the narrative's rounding (`lib/fidelity.js`); every cited id must exist and each statement must cite at least one. One retry with the error fed back, then a deterministic template with `mode:"fallback"` and `fallbackReason`. Also falls back when no key or no usable agent. A live run on RELIANCE.NS produced `mode:"llm"`, both checks passing, six agents completed (2026-12-06).
Evaluation-only prompts: `classify-v1.0` (direction, probabilities, high-risk probability, predicted 5-session volatility, reasoning, claim ids), `judge-v1.0` (supported/unsupported/ambiguous).

## 5. Confidence Outlook

Votes (one per indicator): price vs SMA50 (> bullish, < bearish, equal neutral); RSI14 (>=55 bullish, <=45 bearish, else neutral; ignored outside 0-100); MACD histogram sign, else MACD vs signal line. `n` votes cast; B, R, N counts.
Label: `n<2` -> Neutral with **score null**; `B>=2 and B>R` -> Bullish; `R>=2 and R>B` -> Bearish; else Neutral.
Score: Bullish/Bearish `round(100 * supporting/3)`; Neutral `round(100 * (N + 2*min(B,R))/3)`; always divided by 3 expected votes (missing indicators lower the score); round-half-up. Examples: 3 bullish 100; 2 bullish + 1 bearish 67; bullish+bearish+neutral = Neutral 100.
Uncertainty block (separate fields): `dataCompleteness` (share of price, sma50, rsi, macdHistogram present), `dataRecencyDays` (last bar age), `indicatorAgreement` (largest vote bloc / votes), `conflictCount` (filled by `/api/report`, else null); report adds `agentCoverage` and `newsRecencyDays`. No blended number. Not a probability. A calibrated probability is withheld (s7).

## 6. Benchmark as implemented

- **Universe:** RELIANCE, TCS, INFY, HDFCBANK, ICICIBANK, SBIN, ITC, LT, BHARTIARTL (.NS), benchmark ^NSEI (used only as benchmark, **not a case**). The project fixed these before this protocol; **no liquidity rule was run to choose them** (`results/universe_liquidity.csv` is descriptive: HDFCBANK highest, ITC lowest of the nine).
- **Data:** yfinance, `auto_adjust=True`, 2020-01-01 to 2025-12-31, in `analytics/data/historical/`.
- **Decision dates:** every 5th ^NSEI session within each split; case count dev 882, val 432, test 432. Decision time = NSE close (10:00 UTC) of that date; inputs through `as_of` only (tested).
- **Splits:** dev 2022-01-01..2023-12-31, val 2024, test 2025. A case is kept only if t+5 sessions falls inside its split; the first 5 sessions of val and test are skipped (purge gap).
- **Outcome:** R(t,5) from the instrument's own closes; Bullish >+1%, Bearish <-1%, else Neutral (exactly +/-1% is Neutral). Realised vol = std (ddof 1) of the 5 daily returns after t, x sqrt(252). High-risk = realised vol > per-ticker 75th percentile **fit on dev only** (`results/label_thresholds.json`). Feature threshold for hv20 likewise (`results/thresholds.json`).
- **Freeze:** `results/FROZEN.json` (commit `2f6c950`) hashes config, prompts, rules, thresholds and case files; test commands refuse without a matching file (tested).
- **Systems:** S0 = outlook label as direction, hv20 > dev threshold as high risk, no LLM. S0m = legacy 5-session momentum rule (+/-1%), same risk rule. S1 = one Gemini call (`classify-v1.0`) on the full quantitative bundle (indicators, outlook, market-risk metrics, option block, scenarios, hv20 vs threshold), ticker/benchmark names and ISO dates masked. S2 = S1 + dated news: **forward only**. S3q = four quantitative agents + conflicts -> same classification head, same masking. S3 = S3q + fundamentals + news: **forward only**. S4-A = S3 without news: forward only. S4-B = S3q without marketRisk. S4-C = S3q without conflict reporting. Temperature 0.
- **Subsampling:** LLM systems run on seeded ticker-stratified subsamples (val 40, test 120; ids in `results/subsamples/`) because of rate limits; S0 also scored on the matched subsample.
- **Deviations from Report Chapter 8:** (1) 9 stocks, the NIFTY 50 is not a case; (2) universe not chosen by a stated liquidity rule; (3) S3 on the historical track is S3q without news/fundamentals, so H1 (S2 vs S4-A, MAE) and the news part of H2 cannot be tested historically; (4) LLM systems on 120 of 432 test cases; (5) the predicted-volatility field is an LLM estimate used for MAE; (6) S0 is outlook-rule based and an extra rule S0m is reported; (7) evidence annotation, repeated runs and S4-C-on-test not completed; (8) cost per assessment is **unknown** (no token prices configured; recorded as null); (9) decision dates every 5 sessions rather than daily overlapping cases (the older repo dataset used daily cases).

## 7. Results so far (2025 test unless stated; all preliminary)

**Contamination note:** the older S0 momentum rule was run on the whole 2025 test split before this protocol (`PROGRESS.md`: accuracy 31.30%, macro-F1 30.98%, different rule and daily overlapping cases). It has no fitted parameters beyond dev quantiles, but the year had been looked at. Also yfinance prices are adjusted at download time, and LLMs may have seen 2022-2025 data.

| System (split) | n | Accuracy | Macro-F1 | Risk P/R/F1 | Vol MAE | Latency p50/p95 ms |
|---|---|---|---|---|---|---|
| S0 (test) | 432 | 0.299 | 0.294 | 0.265/0.257/0.261 | 0.077 | 0 |
| S0m (test) | 432 | 0.315 | 0.311 | same | 0.077 | 0 |
| S0 matched subsample (test) | 120 | 0.292 | 0.290 | 0.176/0.143/0.158 | 0.084 | 0 |
| S1 (test) | 120 | 0.375 | 0.355 | 0.176/0.143/0.158 | 0.086 | 1226/1484 |
| S3q (test) | 120 | 0.342 | 0.330 | 0.176/0.143/0.158 | 0.087 | 1295/1594 |
| S4-B (test, **partial**) | 75 | 0.307 | 0.284 | 0.222/0.154/0.182 | 0.093 | 1325/1578 |
| S0 / S0m (val) | 432 | 0.324 / 0.322 | 0.311 / 0.318 | | 0.105 | |
| S1, S3q, S4-B, S4-C (val) | 40 each | 0.225, 0.300, 0.300, 0.300 | 0.211, 0.272, 0.277, 0.276 | | 0.086, 0.084, 0.099, 0.093 | |
| S0 / S0m (dev) | 882 | 0.356 / 0.329 | 0.332 / 0.317 | | | |

Three-class chance is about 0.33. Paired bootstrap (accuracy difference, seeded, 2000 resamples; cases are dependent so intervals are optimistic; **no significance is claimed**), test: S0->S1 +0.083 [+0.025, +0.142] (n=120); S0->S3q +0.050 [0.000, +0.100]; S1->S3q -0.033 [-0.100, +0.033]; S3q->S4-B -0.053 [-0.133, +0.013] (n=75). Val: S0->S1 -0.050 [-0.150, +0.050]; S1->S3q +0.075 [-0.025, +0.175] (n=40).
Probabilities (test): direction Brier S1 0.712, S3q 0.709, S4-B 0.751 versus dev-base-rate 0.696 / 0.696 / 0.708 (LLM worse than base rate); log loss S1 1.162, S3q 1.156; high-risk Brier S1 0.186, S3q 0.185, S4-B 0.176 versus base 0.151 (worse); ECE of the risk probability S1 0.163, S3q 0.155. Reliability plot exists only for the alignment-score calibration (`results/calibration_reliability.png`).
Calibration of the alignment score (hit = Bullish/Bearish label equals realised direction): fit on dev (n=701, hit rate 0.378; score 67 -> 0.411, score 100 -> 0.364). Val n=332 Brier 0.2247 vs base 0.2237; test n=332 Brier 0.2141 vs base 0.2127; neither beats the base rate, so **`calibratedProbability` is withheld**.
Faithfulness: numerical-fidelity failure rate S1 5%, S3q 0%, S4-B 0%; invalid claim-id rate S3q 1.7%, S4-B 4% (test). Failure/invalid-output rate 0 for all completed runs.
**Not available:** evidence support/coverage/unsupported rate (judge not run); repeated-run non-determinism; S4-C on test; S2, S3, S4-A; cost per assessment (unknown); human annotation.
**Final vs partial (state at the end of the 2026-12-06 session):** S0 and S0m (dev, val, test), S1 and S3q test (n=120) and all validation runs are complete for their stated n. S4-B test is **partial, n=75/120**; S4-C test and the repeats were **not run**. The background test run (`run_systems.js --split test --systems S1,S3q,S4-B,S4-C --sample 120`) had been idle, with no output or CPU use, since 10:10 IST with the Gemini quota exhausted, and was stopped; no records were lost (resume skips finished cases). `RUN_REMAINING` was `no`, so nothing was run in this session. `results/FROZEN.json` still verifies (20 files). `score.py` now scores LLM systems only on the frozen 120-case subsample: it had counted one stray out-of-sample S1 record (RELIANCE.NS 2025-01-08) and one stray repeat record, left by the earlier `--limit/--repeats` run; both stay in the file but are excluded and noted in `scores_test.json`. Gemini free tier: 500 requests/day, 15/min; it was exhausted around 10:10 IST and resets roughly three hours later (reported by the API). Evidence support/coverage and the repeat-run non-determinism are **not available**.

## 8. Tests

Last full run (`npm test`, offline): analytics pytest 142, evaluation pytest 31, server node 77, evaluation node 10 = **260 passed, 0 failed**. Report Table 9.1 numbering follows `docs/SCOPE.md` Section 5 (details and file names in `docs/TEST_RESULTS.md`):

| ID | Observed | Status |
|---|---|---|
| T1 SMA/RSI/MACD vs independent reference | SMA within 0.01; RSI, MACD within 0.5 of an independent ewm implementation | pass |
| T2 Black-Scholes S=K=100, T=1, r=0.05, sigma=0.2 | C 10.4506, P 5.5735, parity 4.8771 (`test_one_year_textbook_example`, `results/black_scholes_reference.md`) | pass |
| T3 Delta/Theta | `test_t3_report_reference_greeks` (added): Delta 0.6368 / -0.3632, Theta -6.414 per year = -0.0176 per day, finite-difference agreement | pass |
| T4 invalid ticker / short history | HTTP 400 with `error` (`test_app.py`, `test_data.py`, `app.test.js`, incl. the new `/api/report` pre-check) | pass |
| T5 sigma<=0 or T<=0 | rejected (400 / ValueError) | pass |
| T6 rate 5% -> 0.05 | `server/test/rate.test.js` (added): `percentToDecimal(5) = 0.05` (moved to `client/src/rate.js`), `/api/report` and `/api/options` deliver 0.05 to the analytics service; Flask echoes 0.05. The dashboard form itself was not driven in a browser | pass |
| T7 one agent fails | others preserved (throw and timeout) | pass |
| T8 contract fields | JSON Schema check for all six agents, success and failure | pass |
| T9 missing indicator | score lowered (fixed denominator 3) or null below two votes; no dedicated warning beyond `detail`, `signalsAvailable`, `dataCompleteness` | pass (warning added: `uncertainty.warnings`, `outlook.warnings`, `test_t9_missing_indicator_adds_named_warning`) |

Smoke test (`npm run dev:all` on alternate ports 5100/5101 because 5000/5001 were already occupied by the user's own dev servers, which were left running; no browser): **partly passed.** (1) Valid ticker `RELIANCE.NS` (strike 1500, 30 days, rate 0.05), Gemini disabled: HTTP 200 in 0.6 s; keys `reportId, inputs, assumptions, quant, outlook, overallStatus, agents, conflicts, synthesis, uncertainty, evidence, meta`; **six agents** (technical, options, riskScenario, marketRisk, fundamental completed; news partial), 0 conflicts, `synthesis.mode = fallback` (no LLM), separate uncertainty components; `overallStatus = partial`. (2) Valid ticker with the real Gemini key **did not return within 500 s**: the free-tier quota was exhausted and `server/lib/llm.js` retries each call up to 4 times with waits of up to 65 s, so the report waits on the event-extraction and synthesis calls. The structured LLM report was last confirmed on 2026-12-06 before the quota ran out (RELIANCE.NS, `synthesis.mode = llm`). Not fixed: needs a total report-level deadline. (3) Invalid ticker: the first smoke run found `POST /api/report` returned HTTP 200 with five failed agents (and hung when the LLM was enabled); **fixed** with a fast pre-check, `precheckTicker` in `server/app.js`, which now returns `HTTP 400 {"error":"No price data found for 'NOSUCHTICKERXX.NS'."}` in 0.6 s before any agent or LLM call (also for `/api/agents/run`; test added in `server/test/app.test.js`). A malformed ticker (`!!`) returns 400 `Invalid ticker format.` After the run the alternate-port services (5100, 5101, 5102, Vite 5173) could **not be stopped by me** (the process-kill command was denied); stop them manually. The user's own servers on 5000/5001 were never touched.

## 9. Appendix D confirmations (from code)

- **RSI smoothing:** `pandas_ta.rsi`, default mamode `rma` = Wilder (ewm alpha=1/14, adjust=False). TA-Lib is not in requirements, so the pure-pandas path is assumed (not verified at runtime). Matches an independent ewm implementation within 0.5.
- **EMA/MACD initialisation:** `pandas_ta.ema` default `presma=True` (seeded with an SMA like TA-Lib), adjust=False. Differences from an unseeded ewm are small (tested within 0.5).
- **Adjusted vs raw closes:** adjusted (`auto_adjust=True` in `analytics/data.py`), for live and historical data.
- **Time to expiry:** `T = days/365`; volatility annualised with sqrt(252). Reported in every `/options` response.
- **Theta:** annual theta divided by 365 (per calendar day).
- **Score formula:** section 5. **Routes:** section 3 (Report's `/api/analysis/run` does not exist).
- Other conventions: Vega per 1.00 volatility (also per point), Rho per 1.00 rate; historical volatility window for options = last 126 sessions; Bollinger std is population (ddof 0); `hv20` uses 19 log returns.

## 10. Differences between code and the Synopsis / Report / presentation

The sentence-level list is `docs/REPORT_UPDATES.md` (rewritten from `docs/Report.pdf` and `docs/Synopsis.pdf`; the presentation was not provided). Headlines:
- Report says four agents; there are **six** plus a synthesizer. FR8-FR12 and the pytest suite are "Planned" in the Report; they are built (FR8 partial), 260 tests pass.
- Report model `gemini-3.1-flash-lite`; runs used `gemini-3.5-flash-lite`. Report route `POST /api/analysis/run` does not exist: use `POST /api/agents/run` or `POST /api/report` (`docs/CODE_CONFIRMATIONS.md`).
- Report Tables 10.1/10.2 are templates; now filled for what ran (`docs/RESULTS_TABLES.md`). S2, S3, S4-A, S4-C (test) are "not run"; S4-B is n=75.
- Report 8.2: universe is nine stocks fixed beforehand, no liquidity rule run, ^NSEI is a benchmark, not a case. H1 cannot be tested historically; H2 and H3 are untested on evidence support / S4-C; H4 has latency but no cost.
- Synopsis lists Bollinger, volume, support/resistance, fundamentals, news, Monte Carlo, implied volatility, open interest as planned; all built (open interest untested live); dashboard watchlist/news/evidence/history views have backends only.
- README says "StockLens"; the Report says "QuantLens (formerly StockLens)".

## 11. Known issues, shortcuts, things not run

- **Legacy benchmark files:** `server/evaluation/runBenchmark.js`, `plotBenchmark.py` and `server/evaluation/results/` are marked LEGACY / do not cite (header comment and `LEGACY_DO_NOT_CITE.md`). `docs/PLAN.md` wrongly said they were absent; corrected. `server/benchmark/runS1.js` and `analytics/run_s0_baseline.py` are also legacy.
- Docs `TEST_RESULTS.md` and `REPORT_UPDATES.md` were rewritten against the real PDFs and `SCOPE.md`; the earlier guessed T2-T6 numbering is gone.
- The header of this file still says the SCOPE/Report/Synopsis files live elsewhere; they are now in `docs/` (`SCOPE.md`, `Report.pdf`, `Synopsis.pdf`).
- Two live reports are committed under `data/reports/`; `results/cases/` and `results/llm_cache/` are git-ignored, so `FROZEN.json` hashes depend on regenerating cases with the same library versions.
- `POST /api/report` with the LLM enabled can hang for minutes when the Gemini quota is exhausted (no report-level deadline). T9: no dedicated "indicator missing" warning (partial). No browser test of the dashboard form; no UI for watchlist/evidence/news/history.
- The events extractor counts the same story from several outlets as separate events. The fidelity checker matches numbers at the narrative's own precision and does not check reasoning.
- LLM systems saw anonymised tickers and dates but price levels remain; pretraining leakage is possible. The older S0 rule saw the 2025 test split once (contamination note, section 7).
- `score.py` change: scoring is restricted to the frozen subsample (see section 7).
- Option-chain endpoint, MiniLM default embedding download and `forward_logger.js` have not been run live. Fundamentals were smoke-tested live once (RELIANCE.NS).
- **Not run / incomplete:** S4-C on test; S4-B remainder (75/120); repeats (`--repeats`); evidence judge and human annotation; S2/S3/S4-A forward test (no entries logged); any LLM cost estimate. All blocked by the exhausted Gemini quota with `RUN_REMAINING=no`. To finish: set quota/billing, then `node evaluation/run_systems.js --split test --systems S4-B,S4-C --sample 120` and `... --systems S1,S3q --sample 120 --limit 30 --repeats 3`, then `score.py`, `calibration.py`, `make_tables.py`.
- **FROZEN.json no longer verifies:** `analytics/confidence.py` (T9 warnings added; scoring logic unchanged) and `server/orchestrator/synthesizer.js` (fallback reason text and deadline break; validation logic unchanged) are hashed in the freeze. Until the owner decides whether to record an amendment and re-run `evaluation/freeze.py create`, `run_systems.js --split test`, `s0.py --split test` and test calibration refuse to run. The already-saved test results are unaffected. I did not re-freeze.
- Git line-ending warnings (CRLF) appear on Windows; hashes normalise CRLF to LF.
- The Report and SCOPE call for "no probability unless validated": respected (withheld).

## 12. Commands

Prerequisites: Node 20+ (tested 26), Python 3.12, a Gemini key in `server/.env` (optional). On this machine Python is `.venv312/Scripts/python.exe`.
```
npm run setup                  # venv, deps, server/.env
npm run dev:all                # Flask 5001, Express 5000, Vite 5173   (or: make dev)
npm test                       # all offline suites (251 tests)
curl localhost:5000/api/health
# one report:
curl -X POST localhost:5000/api/report -H "content-type: application/json" -d '{"ticker":"RELIANCE.NS","strike":1500,"days":30,"rate":0.065}'
# benchmark (see results/README.md for the full ordered list):
PY analytics/download_historical.py                       # raw prices (needs internet)
PY evaluation/make_cases.py ; PY evaluation/make_labels.py --split dev ; PY evaluation/s0.py --split dev
node evaluation/run_systems.js --split val --systems S1,S3q,S4-B,S4-C --sample 40
PY evaluation/score.py --split val --systems S0 S0m S1 S3q S4-B S4-C
PY evaluation/freeze.py create        # already done; verify with: PY evaluation/freeze.py verify
node evaluation/run_systems.js --split test --systems S4-B,S4-C --sample 120     # resumes after quota reset
node evaluation/run_systems.js --split test --systems S1,S3q --sample 120 --limit 30 --repeats 3
node evaluation/evidence.js judge --split test --systems S1,S3q --sample 30 ; node evaluation/evidence.js export
PY evaluation/evidence_metrics.py ; PY evaluation/score.py --split test --systems S0 S0m S1 S3q S4-B S4-C
PY evaluation/calibration.py --splits val test ; PY evaluation/make_tables.py --split test
node evaluation/forward_logger.js     # daily, after market close; then forward_score.js after 5 sessions
```
