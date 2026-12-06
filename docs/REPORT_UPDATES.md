# Report, Synopsis and presentation: statements that are now wrong or newly true

Written against the real `docs/Report.pdf` (30 pp.) and `docs/Synopsis.pdf` (9 pp.); `docs/SCOPE.md` is authoritative.
The presentation was not provided, so slide claims are not listed; apply the Report items to the slides. Statuses are
as of 2026-12-06. All research numbers are preliminary (`docs/RESULTS_TABLES.md`).

## A. Report: statements that are now wrong

| Where | Statement | Real status |
|---|---|---|
| Abstract, Sec. 1 (O2), Sec. 7.2, Fig. 7.1 | "four specialist agent modules (Technical, Options, Risk and Scenario, Market Risk)" | **Six** agents (adds Fundamental and News & Event) plus a synthesizer, all on one contract (`server/agents/`) |
| Abstract, Sec. 4.4, Table 4.1/4.2 | News retrieval, synthesizer, conflict checker, retry and fallback, backtesting, benchmark runner: "Planned" (FR8, FR9, FR10, FR11, FR12) | Built. FR8 is partial (point-in-time retrieval store and event extraction exist; historical news is headline-level only, no archive of full text). FR11 benchmark runs: S0, S0m, S1, S3q complete on test (n=432/432/120/120), S4-B partial (n=75), S4-C validation only |
| Sec. 4.4, Table 4.2 | "Four agents + Gemini ... Built, not evaluated" | Six agents; structural tests pass (T7, T8); LLM-based quality is only preliminarily evaluated |
| Sec. 5.1, Table 5.1 | Model `gemini-3.1-flash-lite` | Runs recorded `gemini-3.5-flash-lite` (configurable by environment variable) |
| Sec. 5.2, Table 5.2 | `POST /api/analysis/run` | Does not exist. Real routes: `POST /api/agents/run` (legacy shape) and `POST /api/report` (structured). Full list in `docs/CODE_CONFIRMATIONS.md` |
| Sec. 5.4 | "Retry, fallback and a synthesizer that reconciles agents are planned, not built" | Built: bounded retry, per-agent timeout and isolation, deterministic fallback, synthesizer with numerical-fidelity and claim-id checks (`synthesis.mode`) |
| Sec. 5.4 | "Results are held in memory or simple files" | Still true; reports persist as JSON (last 50) |
| Sec. 6.1, 6.3, 6.4, 6.7 | "to confirm from code" (RSI smoothing, EMA seed, adjusted closes, T=days/365, theta scale); "Gamma, Vega and Rho are planned" | Confirmed: Wilder RSI, SMA-seeded EMA, adjusted closes, T=days/365 with sqrt(252) vol, theta per calendar day; Gamma, Vega, Rho built and tested (`docs/CODE_CONFIRMATIONS.md`) |
| Sec. 6.x, App. C | Confidence Outlook formula not reproduced | Formula documented (`docs/CONFIDENCE_RULE.md`): score = supporting votes / 3 x 100, null below two votes; not a probability |
| Sec. 7.3 | Concurrency not claimed | Agents run concurrently with isolation; latency measured (S3q median 1295 ms, p95 1594 ms on the quant-only variant) |
| Sec. 7.5 | Evidence traceability and conflict reporting "planned, not built" | Built (claims with evidence references, deterministic conflict checker); evidence-support **rate not measured** |
| Sec. 8.2 | NIFTY 50 as benchmark case; a stated liquidity rule chooses the stocks | Nine NSE large caps (RELIANCE, TCS, INFY, HDFCBANK, ICICIBANK, SBIN, ITC, LT, BHARTIARTL) fixed by the project beforehand; **no liquidity rule was run to choose them** (`evaluation/config.json` selectionRule; `results/universe_liquidity.csv` is descriptive only). ^NSEI is the market benchmark, not a case. LLM systems run on 120 of the 432 test cases; decision dates every 5 sessions |
| Sec. 8.4 | S3 = four-agent system | Historical S3 is not run. **S3q** (quant-only agents, no news/fundamentals) is the historical stand-in; full S3, S2 and S4-A are forward-test only |
| Table 9.1 | All tests "Not run", "pytest suite planned" | 254 offline tests pass; T1-T8 pass, T9 partial (`docs/TEST_RESULTS.md`) |
| Table 10.1, 10.2 | Templates with "Not yet measured" | Filled for what was run (`docs/RESULTS_TABLES.md`); S2, S3, S4-A "not run", S4-C "not run" on test |
| Sec. 10.4 | H1-H4 untested | H1 (event features): not testable on historical data, forward test only. H2 (S2 vs S3, evidence support): not tested. H3 (S3 vs S4-C, Brier): S4-C not run on test. H4: latency measured (median/p95), **cost not recorded** |
| Sec. 11 | Limitations "planned mitigation" | Mitigations implemented: frozen protocol, point-in-time as-of layer, purge gap, calibration check (negative result); new limitations in `docs/LIMITATIONS.md` |
| App. D | Items "to confirm from code" | Answered in `docs/CODE_CONFIRMATIONS.md` |

## B. Synopsis: statements that are now wrong

| Where | Statement | Real status |
|---|---|---|
| Sec. 5-7 | Bollinger Bands, volume, momentum, support/resistance, Monte Carlo, implied volatility, put-call ratio/open interest, fundamentals, news agent: "Planned" | Built. Put-call ratio and open interest degrade to `available:false`; not tried against a live NSE chain |
| Sec. 7 | News and Fundamental agents "planned" | Built (six-agent contract) |
| Sec. 6 | Dashboard watchlist, news, evidence and history views "planned" | Backend routes built (`/api/watchlist`, `/api/news`, `/api/evidence`, `/api/reports`); **no UI for them** |
| Sec. 9 | pytest and Postman planned | pytest in use (254 tests); Postman not used |
| Sec. 10 | Expected: benchmark spec, scripts, saved records, comparison and ablation tables, confidence calibration | Exist, incomplete (see below). Calibration done for the alignment score; result is negative, so no probability is shown |
| naming | StockLens vs QuantLens | Report says "QuantLens (formerly StockLens)"; README and UI brand text may still say StockLens |

## C. Newly true (can now be stated, with the stated limits)
* Six agents, one contract, validated by JSON Schema (T8); one failing agent does not stop the rest (T7).
* Calculations validated: T1 indicators, T2 Black-Scholes (10.4506 / 5.5735 / parity 4.8771), T3 Delta 0.6368 / -0.3632 and Theta -6.414 per year (-0.0176 per day) with finite-difference agreement, T4-T6 input handling and 5 % -> 0.05 (API and client converter).
* Confidence Outlook computed in Python; the alignment score is not a probability and `calibratedProbability` is withheld (did not beat the base rate: validation n=332 Brier 0.2247 vs base 0.2237; test n=332 0.2141 vs 0.2127).
* Frozen leakage-controlled benchmark: chronological dev/validation/test with purge gap; `results/FROZEN.json` hash guard; labels computed after predictions.
* Test-split results (2025, preliminary): S0 accuracy 0.299 / macro-F1 0.294 (n=432); S1 0.375 / 0.355 and S3q 0.342 / 0.330 (n=120; matched S0 0.292 / 0.290); S4-B 0.307 / 0.284 (n=75, partial). Paired bootstrap: S0->S1 +0.083 accuracy [+0.025, +0.142]; S1->S3q -0.033 [-0.100, +0.033]; S3q->S4-B -0.053 [-0.133, +0.013]. No significance claim: cases overlap in time and across tickers, one test year, small n.
* Negative/neutral findings to report honestly: S3q did not beat S1; LLM direction Brier (0.712 / 0.709) is worse than the dev base-rate predictor (0.696); LLM high-risk Brier is worse than base rate; S1 risk F1 (0.158) is below S0 on the full set (0.261).

## D. Still not done (do not claim)
* Evidence support, coverage and unsupported-claim rate (automated judge not run: Gemini quota; no human labels).
* S2, full S3, S4-A (need news and fundamentals; forward test only, no entries logged yet), S4-C on the test split, S4-B beyond 75 cases, repeated-run variability, cost per assessment.
* Predictive accuracy, superiority of agents over a single LLM or the rule baseline, calibrated probabilities, improved event-aware risk assessment: **not demonstrated**.
* Legacy `server/evaluation/runBenchmark.js` and its results are a pre-protocol latency/completeness comparison; do not cite them.
