# 05 Final report material, chapter by chapter

Written for: the QuantLens student team, who must update the existing report (`docs/Report.pdf`, 30 pages) before submission.
For each chapter: **(a)** what is now outdated, **(b)** new text you can paste, **(c)** tables and figures to update with the exact
numbers and the file they come from. Text in (b) uses only facts I checked in code or result files; where I could not check
something I say so in a note. Details behind every number are in files 01 to 04.

How I read the old report: I extracted the text of `docs/Report.pdf` (the figures and equations are images, so I did not see
those). Chapter and table numbers below are the old report's own. "Old text" quotes are short.

## What changed since the first report (quick list)

| Topic | First report | Now (source) |
|---|---|---|
| Agents | 4 (Technical, Options, Risk and Scenario, Market Risk) | **6** (adds Fundamental and News) plus a synthesizer; common contract with claims and evidence (`server/agents/`, `server/orchestrator/`) |
| Greeks | Delta, Theta; Gamma/Vega/Rho "planned" | Delta, Gamma, Vega, Theta, Rho built (`analytics/blackscholes.py`, `options.json` fixture) |
| Fundamentals, news | planned | built (`analytics/fundamentals.py`, `analytics/news_retrieval.py`, `server/agents/{fundamental,news}Agent.js`) |
| Synthesizer, conflict checker, retry, fallback | planned | built (`server/orchestrator/{synthesizer,conflicts}.js`, `server/lib/resilience.js`) |
| Tests | pytest "planned", all "Not run" | 318 tests passing in my run (section "Implementation and Testing") |
| Benchmark | design only, no results | frozen protocol and preliminary results (`results/`) |
| Frontend | one dashboard | 10-view dashboard (`client/src/lib/views.js`) |
| Confidence Outlook | formula "not reproduced" | formula documented and verified (`analytics/confidence.py`, `docs/CONFIDENCE_RULE.md`) |

---

## Front matter: Abstract (old Abstract, page 5)

**(a) Outdated:** "four specialist agent modules"; "At the time of writing the four agents, the Confidence Outlook and the frontend are built; news retrieval, backtesting, conflict checking and the benchmark are not. No benchmark results are reported."

**(b) Pasteable text:**

> QuantLens is a full-stack platform that separates calculation from interpretation. A Python (Flask) service calculates technical indicators, historical volatility, Black-Scholes option values and their sensitivities (Delta, Gamma, Vega, Theta, Rho), beta against the NIFTY 50 and company fundamentals. A Node.js (Express) orchestrator runs six specialist agents (Technical, Options, Risk and Scenario, Market Risk, Fundamental, News) that return a common structured output, applies a rule-based conflict checker, and asks Gemini only to write a structured summary, which is accepted only if every number matches the calculated inputs and every statement cites evidence; otherwise a rule-based summary is shown. A React dashboard with ten views presents the results. The Confidence Outlook is a Bullish, Neutral or Bearish label with a 0 to 100 score that measures how closely three indicators agree; it is not a probability, and a calibration check on held-out years showed it does not beat a base-rate guess, so no probability is displayed. A frozen, leakage-controlled benchmark on nine NSE large-cap stocks (development 2022-2023, validation 2024, test 2025) gives preliminary results: three-class direction accuracy between 0.22 and 0.38 against about 0.33 for chance, and the language-model systems on a 120-case test subsample do not beat an always-Neutral guess (0.483). The results do not show predictive skill; the hypotheses about news, agent structure and conflict reporting remain untested or inconclusive.

**(c)** Numbers come from `results/scores_test.json`, `results/table_10_1_main.md`, `results/calibration.json`, and the label counts in file 04 section 3.

---

## Chapter 1 Introduction

**(a) Outdated:** O1 lists "Delta, Theta"; O2 "four specialist agent modules"; 1.6 says contributions (iii) and (iv) are "design contributions" only; the report claims no benchmark exists.

**(b) Pasteable text (replace O1, O2, and the 1.6 contributions sentence):**

> O1. Build a quantitative engine for indicators, volatility, Black-Scholes values, the five Greeks and price scenarios, kept independent of the LLM.
> O2. Build six specialist agent modules (Technical, Options, Risk and Scenario, Market Risk, Fundamental, News) and an Express orchestrator that return a common structured output with evidence references.
> O5. Run a leakage-controlled benchmark and report honestly what has and has not been run.
>
> Contributions (i) a documented architecture that separates calculation, interpretation and confidence, (ii) a precise definition of the Confidence Outlook and a test showing it is not a calibrated probability, and (iii) a frozen benchmark protocol with preliminary results, exist now. The benchmark does not show predictive skill; its value is as a documented negative and inconclusive result.

**(c)** No tables. Keep the research questions RQ1 to RQ4 but add a note that RQ1 (event-aware news) could not be tested on historical data (`results/table_10_1_main.md`: S2 "not run: forward test only").

---

## Chapter 2 Literature Review

**(a) Outdated:** nothing factual about the papers. One sentence: "none of the reviewed works measures evidence support or calibration" is still a claim limited to the seven papers (the old text already says so).
**(b) Pasteable text (optional addition at 2.8 or 2.6):**

> The calibration of LLM-stated probabilities was checked in this project on held-out data. The Brier scores of the language-model direction probabilities (0.7116 and 0.7092 on the test subsample) were worse than a base-rate predictor (0.6965), consistent with the concern from Guo et al. [12] that stated confidence need not be reliable. This is one small experiment and not a general finding.

**(c)** Table 2.1 unchanged. Source of the numbers: `results/scores_test.json` (`brier_direction`, `brier_direction_base_rate`).
Before submission: references [9] and [13] still say "Add edition" and "Add access date" in the PDF. I cannot fill these from the project files.

---

## Chapter 3 Research Gap, Hypotheses and Contributions

**(a) Outdated:** Table 3.1 and the H1 to H4 text say the experiments are planned. S4-A, S2, S3 are not testable historically.
**(b) Pasteable text (add under 3.4):**

> Status of the hypotheses. H1 (event-aware news) cannot be tested on historical data because no point-in-time news archive was available; it is deferred to a forward test whose logger exists but has no scored entries. H2 (agent structure) was tested only in a reduced form: the quantitative-only agent system S3q was compared with the single call S1 on 120 test cases with equal inputs, and S3q was not better (accuracy difference -0.033, 95% interval [-0.100, +0.033]). The evidence-support metric designated as primary for H2 was not measured. H3 (conflict reporting and probabilities) was tested for the alignment score only, which failed calibration; the S4-C ablation was run on validation (40 cases) but not on the test split. H4 (cost) was measured as latency (median 1226 ms for S1 and 1295 ms for S3q per call on the test subsample); cost per assessment was not recorded.

**(c)** Latency from `results/table_10_1_main.md`. S3q->S4-C on validation: `scores_val.json` paired block (0.0 [-0.075, +0.075]).

---

## Chapter 4 Requirements and Project Scope

**(a) Outdated:** Table 4.1 (FR8 Planned, FR9 "Not verified; treat as Planned", FR10 Planned, FR11 Planned, FR12 Planned); Table 4.2 (everything about news, synthesizer, backtesting, pytest "Planned"); the status label definition says Built means "not independently verified by inspection of the code".

**(b) Pasteable text (replace the status-label paragraph):**

> Status labels used in this report: Built (implemented and covered by passing offline tests), Partial, Planned and Not evaluated (exists, but no validated evidence of value). Status was checked against the code and the test suite on 2026-12-07.

**(c) Updated Table 4.1 (honest status):**

| ID | Requirement | New status | Evidence (checked) |
|---|---|---|---|
| FR1 | Ticker, yfinance history, invalid ticker, short history | Built | `analytics/data.py`, tests T4 |
| FR2 | SMA50, RSI14, MACD(12,26,9), log returns, historical volatility | Built (plus Bollinger, volume, support/resistance, momentum) | `analytics/indicators.py`, `historical_volatility.py` |
| FR3 | Black-Scholes call/put, configurable rate | Built (with dividend yield) | `analytics/blackscholes.py` |
| FR4 | Five scenarios -10,-5,0,+5,+10% | Built | `analytics/app.py` `SCENARIO_CHANGES` |
| FR5 | Agents with common contract | Built, **six** agents | `server/agents/`, schema in `server/schemas/` |
| FR6 | Confidence Outlook for stock and NIFTY 50 | Built; not a probability; calibration failed | `analytics/confidence.py`, `results/calibration.json` |
| FR7 | Dashboard | Built, ten views | `client/src/lib/views.js` |
| FR8 | Dated news with source and timestamp; vector store | **Partial**: retrieval store and verbatim-checked event extraction exist; historical news is headline level; the report's MiniLM choice: the code defaults to a no-download embedding and uses MiniLM only if `QUANTLENS_EMBEDDING=minilm` is set | `analytics/news_retrieval.py` (lines ~139) |
| FR9 | Fundamental metrics | Built, **latest snapshot only, not point-in-time** | `analytics/fundamentals.py` |
| FR10 | Synthesizer, conflict checker, retry, fallback | Built | `server/orchestrator/`, `server/lib/resilience.js` |
| FR11 | Backtesting and benchmark runner S0 to S4 | **Partial**: S0, S0m, S1, S3q run on test; S4-B partial (n=75); S4-C validation only; S2, S3, S4-A forward-test only | file 04 section 12 |
| FR12 | Gamma, Vega, Rho | Built | `options.json` fixture, `analytics/tests/test_greeks.py` |

**Updated Table 4.2 (status matrix):**

| Component | Status | Evidence |
|---|---|---|
| React + Vite frontend (10 views) | Built; component tests pass; not user-tested | `client/test/` (54 tests) |
| Express orchestrator | Built | `server/app.js`, `server/test/` |
| Flask quant service | Built | `analytics/app.py`, `analytics/tests/` |
| Indicators and volatility | Built, validated against an independent implementation | `test_indicators.py` (T1) |
| Black-Scholes and Greeks | Built, validated (textbook case, parity, finite differences) | `test_blackscholes.py`, `test_greeks.py`, `results/black_scholes_reference.md` |
| Six agents + Gemini synthesis | Built; structure tested (T7, T8); **quality only preliminarily evaluated** | `server/test/agents.test.js`, `results/` |
| Confidence Outlook | Built; **not evaluated as predictive** (calibration failed) | `results/calibration.json` |
| News retrieval and event extraction | Partial (see FR8) | above |
| Conflict checker | Built | `server/orchestrator/conflicts.js` (9 rules) |
| Synthesizer + fallback | Built | `server/orchestrator/synthesizer.js` |
| Backtesting / benchmark | Partial | `results/`, `evaluation/` |
| Test suite | Built: 318 tests passed in my run | see Chapter 9 |
| Evidence support / unsupported-claim rate | **Not evaluated** (judge not run) | file 04 section 12 |
| Forward test (S2, S3, S4-A) | Planned; logger built | `evaluation/forward_logger.js` |

---

## Chapter 5 System Architecture

**(a) Outdated:** Fig 5.1 (four agents, dashed planned parts); Table 5.1 "Planned: MiniLM, ChromaDB, pytest" and model `gemini-3.1-flash-lite`; Section 5.2 "exact call pattern ... not independently verified"; Table 5.2 including `POST /api/analysis/run` (does not exist); Section 5.4 "retry, fallback and a synthesizer ... planned, not built".

**(b) Pasteable text (replace 5.2 and 5.4 core):**

> A single analysis in the dashboard issues parallel requests for prices, indicators, option values and the outlook of the stock and the benchmark, then a request that runs the six agents (technical, marketRisk, fundamental and news in parallel; riskScenario after options), applies nine rule-based conflict checks, and asks Gemini for a structured summary. The Gemini output is accepted only if every number appears in the calculated inputs (within rounding) and every statement cites valid claim identifiers; after two failed attempts, or if the model is unavailable, a deterministic template is used and the response is marked "fallback". Each agent runs with a time limit (90 s default) and a failure is isolated so the others still return. Calls to the quant service time out at 25 s and are retried up to twice with exponential back-off. Reports are saved as JSON files (the last 50 are kept); no database is used. The platform runs locally and no public deployment is claimed.

**(c) Updated Table 5.1:** Frontend React 19 + Vite; Orchestration Node.js + Express; Quant service Python + Flask + yfinance; LLM Gemini via `@google/genai` (model set by the `GEMINI_MODEL` variable: code default `gemini-3.1-flash-lite`, recorded benchmark runs `gemini-3.5-flash-lite`); Retrieval: ChromaDB with a hashing embedding by default (`analytics/news_retrieval.py`); Tests: pytest and Node's test runner.

**Updated Table 5.2 (real routes, from `server/app.js`):** GET `/api/health`, `/api/analytics-health`, `/api/stock/:ticker`, `/api/prices/:ticker`, `/api/trend/:ticker`, `/api/outlook/:ticker`, `/api/options/:ticker`, `/api/options-chain/:ticker`, `/api/fundamentals/:ticker`, `/api/news/:ticker`, `/api/market-risk/:ticker`, `/api/watchlist`, `/api/backtest/summary`, `/api/calibration`, `/api/reports`, `/api/reports/:id`, `/api/evidence/:reportId`; POST `/api/agents/run`, `/api/report`, `/api/explain`, `/api/analyze`, `/api/watchlist`; DELETE `/api/watchlist/:ticker`. Remove `POST /api/analysis/run`.
Redraw Fig 5.1 with six agents, conflict checker, synthesizer and fallback as solid boxes; Fig 5.2 sequence as in file 03 section 6. I could not see the old figures (images).
**Note:** in file 03 I flagged two behaviours worth a quick check before you describe the request flow as "one report per click": the client's two calls (agents/run, explain) may build the report twice, and the Benchmark box may not reach the agents.

---

## Chapter 6 Quantitative Finance Methodology

**(a) Outdated:** every "to confirm from code" sentence in 6.1, 6.3, 6.4, 6.6, 6.7; "Delta and Theta" only; 6.8 says "Position profit and loss is not claimed".

**(b) Pasteable text (replace the "to confirm" statements):**

> 6.1 Closing prices are adjusted for splits and dividends at download (yfinance `auto_adjust=True`); a minimum of 50 sessions is required, and for any historical experiment only rows dated on or before the decision date are used.
> 6.3 RSI(14) uses Wilder smoothing (an exponential-type running average) through the pandas_ta library.
> 6.4 MACD uses 12 and 26-period exponential averages with the signal line a 9-period average; the first EMA value is seeded with a simple average (TA-Lib convention).
> 6.5 Historical volatility uses the sample standard deviation (divisor n-1) of daily log returns multiplied by sqrt(252); the options engine uses a 126-session window.
> 6.6 Time to expiry is T = days/365 (calendar) while volatility is annualised with 252 trading days; this mixed convention is deliberate and is stated in the API response. The model includes an optional continuous dividend yield (default 0).
> 6.7 The engine reports Delta, Gamma, Vega, Theta and Rho. Theta is per calendar day (annual Theta divided by 365); Vega and Rho are reported per 1.00 change and per one percentage point (divided by 100).
> 6.8 In the dashboard, a long position's profit and loss in a scenario is computed as scenario premium minus entry premium, where the entry premium is the model's own base-case price, not a market quote.

**(c) Update:** Table 6.1 "Validation plan" column to "Validated" with the test file: T1 `test_indicators.py`; T2 `test_blackscholes.py` (10.4506, 5.5735, parity 4.8771); T3 `test_greeks.py` (Delta 0.6368/-0.3632, Theta -6.414/year, -0.0176/day, finite differences); `results/black_scholes_reference.md`. Add worked numbers from file 01 if you want a real-data example (RELIANCE.NS call 37.03 at strike 1350, 30 days, 5%, 25.03% volatility: `client/test/fixtures/options.json`).
Also add Monte Carlo (100,000 antithetic paths, standard error, `analytics/montecarlo.py`) and implied volatility (Newton with bisection fallback) as cross-checks.

---

## Chapter 7 Multi-Agent Framework

**(a) Outdated:** 7.2 "The four agents" and Fig 7.1 / Table 7.1; 7.3 "concurrency, retry and fallback not claimed"; 7.4 "exact scoring rule is not reproduced"; 7.5 "Planned behaviour, not built"; 7.6 mitigation text.

**(b) Pasteable text:**

> 7.2 The six agents. Technical (trend and momentum), Options (Black-Scholes values and Greeks), Risk and Scenario (profit and loss under five price shocks and breakevens), Market Risk (beta, correlation, relative return and volatility against the NIFTY 50), Fundamental (valuation, profitability, leverage and growth bands from a latest snapshot, with generic non-sector thresholds) and News (retrieved headlines and events kept only if the quoted evidence appears word for word in the article).
> 7.3 Every agent returns agentName, status (completed, partial, failed or skipped), findings, metrics, warnings and claims; each claim has an identifier, a stance (bullish, bearish, neutral or risk) and evidence references to a metric, an article or a scenario row. The orchestrator runs the agents concurrently (except Risk and Scenario, which needs the options result) and isolates each failure.
> 7.4 Confidence Outlook rule. Three indicators vote: price against SMA50, RSI(14) (bullish at 55 or above, bearish at 45 or below) and the sign of the MACD histogram. With B bullish, R bearish and N neutral votes: if fewer than two votes are cast, the label is Neutral and the score is empty; if B is at least 2 and exceeds R the label is Bullish with score round(100 x B/3); symmetrically for Bearish; otherwise the label is Neutral with score round(100 x (N + 2 x min(B,R))/3). The divisor is always 3, so a missing indicator lowers the score. The score measures how well the votes fit the label, so a perfectly mixed set (one vote of each kind) scores 100 for Neutral. It is not a probability.
> 7.5 Nine rule-based conflict checks (for example a Bullish outlook with RSI above 70, or a stock and benchmark moving in opposite directions) are reported side by side rather than averaged. Uncertainty is reported as separate components: data completeness, data recency, indicator agreement, missing indicators and conflict count.
> 7.6 Gemini is used for summary writing, event extraction and, in the benchmark, classification. Its output is checked for numerical fidelity and claim-identifier validity, retried up to twice, and replaced by a template if it fails; the mode ("llm" or "fallback") is always reported.

**(c)** Fig 7.1 and Table 7.1: add Fundamental and News rows; "Must not" column for Fundamental: present generic bands as sector-relative judgments; for News: present an event without a verbatim excerpt. Sources: `server/agents/*.js`, `server/orchestrator/*.js`, `analytics/confidence.py`.

---

## Chapter 8 Benchmark and Experimental Methodology

**(a) Outdated:** "It is a design: none of it has been run"; 8.2 "(5 to 10, chosen by a stated liquidity rule)"; Table 8.3 S3 "Four-agent system" and S4 ablations as if all run; Table 8.2 includes news records for S2/S3.

**(b) Pasteable text:**

> The protocol was frozen on 2026-12-06 (`results/FROZEN.json`, SHA-256 fingerprints of the configuration, rules, prompts, thresholds and case files) before the 2025 test split was evaluated, and the test labels were computed after the predictions. Nine NSE large-cap stocks (RELIANCE, TCS, INFY, HDFCBANK, ICICIBANK, SBIN, ITC, LT, BHARTIARTL) were fixed by the project in advance; no liquidity ranking was run (`evaluation/config.json`). One decision is made every five sessions at the NSE close; the label is the next five-session simple return (Bullish above +1%, Bearish below -1%, otherwise Neutral) and a high-risk label for realised volatility above the stock's development-period 75th percentile. Splits are chronological (development 2022-2023, validation 2024, test 2025) with a five-session purge gap. Because the historical period has no point-in-time news or fundamentals, S2, S3 and S4-A can only be run as a forward test; the historical stand-in for S3 is S3q (the four quantitative agents plus the conflict checker). The language-model systems are run on a fixed stratified subsample of 120 test cases (40 for validation) because of quota; S0 is also scored on the same cases for a matched comparison. Comparisons use a paired bootstrap (2000 resamples, seed 7); because cases overlap in time and across stocks, the intervals are optimistic.

**(c) Update:** Table 8.2 (add "S2/S3 forward only"), Table 8.3 with the ids S0, S0m, S1, S2, S3, S3q, S4-A, S4-B, S4-C (file 04 section 6), Fig 8.1 (add the purge gap and the freeze point). Add 8.7 threat: "the language model may have seen the period; an earlier momentum rule had been evaluated on the 2025 data before the protocol (`docs/HANDOFF.md:175`)".

---

## Chapter 9 Implementation and Testing

**(a) Outdated:** all of 9.2 ("planned", "Not run"), 9.3.

**(b) Pasteable text and real counts.** I ran `npm test` on 2026-12-07 (exit code 0): analytics pytest **144** passed; evaluation pytest **31**; server Node **79**; evaluation Node **10**; client Node **54**; total **318**. Log: scratchpad `npmtest.log` (not in the repo).

> The offline suite (318 tests, run with `npm test`; the data provider and Gemini are mocked or replaced by fixtures) passed in full on 2026-12-07. It covers indicators against an independent implementation, Black-Scholes against a textbook case, put-call parity and finite-difference checks of the Greeks, input validation, orchestration with a forced agent failure, the agent output contract against a JSON schema, the conflict rules, the numerical-fidelity checker, retry and timeout behaviour, the leakage and frozen-protocol guards of the benchmark, the metric functions, and the client's formatting and rendering of every view. These tests check software behaviour, not the usefulness of the analysis.

**(c) Updated Table 9.1** (use `docs/TEST_RESULTS.md` test mapping, which I checked against test names where noted):

| ID | Component | New status | Evidence |
|---|---|---|---|
| T1 | SMA, RSI, MACD | Pass | `test_indicators.py::test_t1_library_matches_manual` |
| T2 | Black-Scholes reference | Pass | `test_blackscholes.py::test_one_year_textbook_example` |
| T3 | Delta, Theta | Pass | `test_greeks.py::test_t3_report_reference_greeks` |
| T4 | Invalid ticker, short history | Pass | `test_app.py`, `test_data.py` |
| T5 | sigma or T not positive | Pass | `test_app.py`, `test_greeks.py` |
| T6 | Rate 5% sent as 0.05 | Pass | `test_app.py`, `server/test/rate.test.js` |
| T7 | One agent fails | Pass | `server/test/orchestrator.test.js` |
| T8 | Agent contract | Pass | `server/test/agents.test.js` |
| T9 | Outlook with a missing indicator | Pass (test exists and passed in my run) | `test_confidence.py::test_t9_missing_indicator_adds_named_warning`. Note `docs/REPORT_UPDATES.md` says "partial"; see `DOC_CONFLICTS.md` |

Correct `docs/TEST_RESULTS.md` (260 = 142+31+77+10, no client tests) to 318 if you quote it.
**9.3 replacement:** "Not built or not run: evidence-support judging and human annotation, the forward test (S2, S3, S4-A), S4-C on the test split, S4-B beyond 75 cases, cost per assessment, a historical options-chain analysis, a database."

---

## Chapter 10 Results and Discussion

**(a) Outdated:** "No experiment has been run"; Tables 10.1 and 10.2 templates.

**(b) Pasteable text:**

> All results are preliminary. On the 2025 test split, the rule-based baseline S0 (Confidence Outlook mapped to direction) had accuracy 0.299 and macro-F1 0.294 on 432 cases; on the 120-case LLM subsample the matched S0 scored 0.292 and 0.290. The single-call S1 scored 0.375 and 0.355 and the agent system S3q 0.342 and 0.330. Chance for three classes is about 0.33, and an always-Neutral guess scores 0.483 on that subsample (0.373 on the whole test set), so none of the systems can be said to predict direction. The paired accuracy difference S0 to S1 was +0.083 (95% bootstrap interval +0.025 to +0.142), but it reversed on the validation split (-0.050, interval -0.150 to +0.050, 40 cases), and the intervals are optimistic because cases overlap. S3q was not better than S1 (-0.033, [-0.100, +0.033]), and removing the market-risk agent (S4-B, 75 cases) changed accuracy by -0.053 [-0.133, +0.013]. The language-model direction probabilities were worse than a base-rate predictor (Brier 0.712 and 0.709 against 0.696) and the Confidence Outlook score did not beat the base rate on validation (0.2247 against 0.2237) or test (0.2141 against 0.2127), so no probability is shown. Numerical fidelity errors occurred in 5% of S1 texts and 0% of S3q texts. Median latency per call was 1226 ms (S1) and 1295 ms (S3q).

**(c) Tables to fill (exact numbers and files):**
- **Table 10.1** from `results/table_10_1_main.md` (copy file 04 section 9 table). Add a column "Always-Neutral accuracy on the same cases" (0.373 full test, 0.483 subsample; derived from `results/labels_test.csv`, `results/subsamples/test_120.json`).
- **Table 10.2** from `results/table_10_2_ablation.md`: S3q 0.342/0.330 (n 120); S4-B 0.307/0.284 (n 75); S4-C not run on test (validation: 0.300/0.2760, n 40, `scores_val.json`).
- Add **Table 10.3** calibration (`results/calibration.json`): dev n 701 (bins 67: 0.4107 n 222; 100: 0.3638 n 479; base 0.3780); val n 332 Brier 0.22469 vs 0.22373, ECE 0.0483; test n 332 Brier 0.21412 vs 0.21271, ECE 0.0939.
- Add the confusion matrices (file 04 section 9) as a figure if you want.
- **10.2 reference case:** change "the engine has not yet been compared" to: "The engine reproduces these values: call 10.4506, put 5.5735, parity residual 0 (`results/black_scholes_reference.md`)."
- **10.4 discussion:** H1 not testable historically; H2 reduced test negative; H3 calibration negative; H4 latency measured, cost not.

---

## Chapter 11 Limitations, Future Work and Conclusion

**(a) Outdated:** Table 11.1 mitigation column as "planned"; "No results yet"; Conclusion "four agent modules ... Until the benchmark is run".

**(b) Pasteable text:**

> Limitations. (1) Results are preliminary: one test year, nine large-cap stocks, overlapping cases, and LLM comparisons on 120 cases. (2) No system beat an always-Neutral guess on the LLM subsample; the project makes no claim of predictive skill or profitability. (3) The language model may have seen the 2022-2025 period; tickers and dates were anonymised in prompts but this does not remove the risk. An earlier momentum rule was evaluated on the 2025 data before the protocol was written. (4) Fundamentals and news are latest or headline-level snapshots, not point-in-time, so the full six-agent system could not be tested historically. (5) Fundamental bands are generic and not sector-adjusted. (6) Black-Scholes uses historical volatility and constant-rate, European, no-jump assumptions, so option values are theoretical. (7) The Gemini free-tier daily quota stopped the S4-B run at 75 cases and prevented the S4-C test run, the repeated-run check and the evidence judge. (8) The frozen-file hashes no longer all match (two files edited after the freeze: `analytics/confidence.py`, `server/orchestrator/synthesizer.js`); the edits did not change label or score logic by my reading of the diffs.
> Future work. Run the forward test for S2, S3 and S4-A; complete S4-B and S4-C; run the evidence judge with human labels; record cost; widen the universe and the period; compare against implied volatility from option quotes; add sector-adjusted fundamental bands.
> Conclusion. QuantLens separates calculation, interpretation and confidence: Python calculates, six agents structure the evidence, a rule-based checker and a validated summary step report it, and React displays it. The software and its tests are complete for the scope described; the preliminary benchmark shows no evidence that the language-model or agent systems predict five-session direction better than simple baselines, and the alignment score is not a calibrated probability.

Reasons for caveat (7) come from `docs/STATUS.md` ("Gemini free tier: 500 requests/day exhausted on 2026-12-06"); I did not verify the quota claim independently.

**(c)** Table 11.1: rewrite the mitigation column as "Implemented" (frozen protocol, as-of layer, purge gap, calibration check, fidelity checker) and add the new limitations above.

---

## Appendices

### Appendix A (agent schema)
**(a)** The example is a placeholder with `"status": "ok"`. **(b)** The real status values are completed, partial, failed, skipped (`server/schemas/agent.schema.json`, `server/lib/agentResult.js`). Replace the JSON with the contract in file 03 section 2, or a real response from `client/test/fixtures/agents_run.json` (6 agents plus a legacy synthesis entry; the News agent status is `partial` there).

### Appendix B (experiment record)
**(a)/(b)** Fields in `results/runs/*/*.jsonl` include case id, system, repeat, prediction, probabilities, risk flags, latency and a created time. I did not list every real field name; open one line of `results/runs/test/S1.jsonl` to confirm before copying the table.

### Appendix C (reproducibility)
Replace the checklist with the command table in `results/README.md` (14 steps, from `make_cases.py` to `make_tables.py`). Add: raw prices must be downloaded first (`analytics/download_historical.py`); `results/cases/` and `results/llm_cache/` are git-ignored, so the case-file hashes depend on regenerating them with the same library versions (`docs/HANDOFF.md:239`).

### Appendix D: "items to confirm from code", now answered (checked in code)

| Item | Answer | File |
|---|---|---|
| RSI smoothing | Wilder (RMA), via `pandas_ta.rsi` | `analytics/indicators.py` |
| EMA initialisation for MACD | seeded with a simple average (TA-Lib convention), via `pandas_ta.macd` | `analytics/indicators.py` |
| Adjusted or raw closes | adjusted (`auto_adjust=True`) | `analytics/data.py` `_download` |
| Time-to-expiry convention | T = days/365; volatility annualised with sqrt(252) (mixed, documented in the API) | `analytics/blackscholes.py`, `options.json` `assumptions.time_convention` |
| Theta scaling | per calendar day (annual / 365) | `options.json` `assumptions.theta_convention` |
| Confidence Outlook formula | see section 7.4 text above | `analytics/confidence.py`, `docs/CONFIDENCE_RULE.md` |
| Full route list | see Table 5.2 above | `server/app.js`; Flask routes in `analytics/app.py` |

Final audit note (replace): "Built: six agents, quant engine with five Greeks, Confidence Outlook (not a probability), conflict checker, synthesizer with fallback, ten-view dashboard, 318 passing offline tests. Partial: news retrieval and the benchmark (S4-B at 75 of 120 cases; historical news headline-level). Planned: forward test (S2, S3, S4-A), evidence judging, cost measurement. Not evaluated: predictive value of any system, evidence support, calibrated probabilities."

## What I did not verify

- I could not read the report's figures and equations (images in the PDF).
- I did not re-run the benchmark, the live app or Gemini.
- Claims about quota exhaustion come from `docs/STATUS.md` and `docs/LIMITATIONS.md` and were not tested.
- Reference [9] and [13] details and the certificate and declaration dates need the team's own input.
