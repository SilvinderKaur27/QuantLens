# Implementation status (report Table 4.2 matrix)

Status values: **Built** (code + passing offline tests), **Partial**, **Planned**, **Not evaluated** (exists, no validated
evidence of value). Evidence = file or command. Updated 2026-12-06. All research results are PRELIMINARY.

| Component | Status | Evidence |
|---|---|---|
| Price data, as-of truncation, thread-safe cache, stale fallback | Built | `analytics/data.py`, `tests/test_data.py` |
| SMA/RSI/MACD, Bollinger, volume trend, support/resistance, momentum, hv20 | Built | `analytics/indicators.py`, `tests/test_indicators.py` (T1) |
| Black-Scholes(-Merton), Delta, Gamma, Vega, Theta, Rho, dividend yield | Built | `tests/test_greeks.py` (finite differences, parity), `results/black_scholes_reference.md` |
| Implied volatility solver; Monte Carlo pricer | Built | `tests/test_implied_vol.py`, `tests/test_montecarlo.py` |
| Confidence Outlook + uncertainty block (Python) | Built | `analytics/confidence.py`, `docs/CONFIDENCE_RULE.md`, `tests/test_confidence.py` |
| Calibrated probability for the score | **Withheld** | `results/calibration.json`: Brier did not beat the base rate on val (0.2247 vs 0.2237) or test (0.2141 vs 0.2127) |
| Technical, Options, Risk&Scenario, Market-Risk agents | Built | `server/agents/*`, `server/test/agents.test.js` |
| Fundamental agent / `/fundamentals` | Built (live data not point-in-time) | `analytics/fundamentals.py`, tests; live smoke ok |
| News store, as-of retrieval, event extraction with verbatim check, news agent | Built | `analytics/news_retrieval.py`, `server/lib/events.js`, tests; `docs/NEWS_SOURCES.md` |
| Agent contract + claims with evidence | Built | `server/schemas/agent.schema.json`, T8 tests |
| Conflict checker | Built | `server/orchestrator/conflicts.js`, `conflicts.test.js` |
| Synthesizer with fidelity + claim-id checks, retry, fallback | Built | `server/orchestrator/synthesizer.js`, tests; live report returned `mode: llm`, both checks pass |
| Resilience (timeouts, retries, 429 delay, stale flag, isolation) | Built | `server/lib/resilience.js`, T7 tests |
| `POST /api/report`, `/api/explain` (server-side numbers), legacy routes | Built | `server/app.js`, `app.test.js` |
| Prices, watchlist, evidence, backtest summary, calibration, options-chain endpoints | Built (options chain needs listed options; returns `available:false` otherwise) | `docs/API.md`, `phase6.test.js`, `test_optionschain.py` |
| Frozen-protocol guard, leakage test, labels, splits with purge gap | Built | `evaluation/tests/test_protocol.py`, `results/FROZEN.json` (commit 2f6c950) |
| Metrics (accuracy, F1, MAE, Brier, log loss, ECE, bootstrap, latency, cost, ...) | Built | `evaluation/tests/test_metrics.py` |
| S0, S0m (rules) | Built, evaluated (dev/val/test) | `results/scores_*.json` |
| S1 (single LLM) | Evaluated on val (n=40) and test (n=120 stratified subsample) | `results/scores_*.json` |
| S3q (multi-agent, quantitative inputs) | Evaluated on val (n=40) and test (n=120) | same |
| S4-B (drop marketRisk) | **Partial**: val 40/40, test 75/120 | quota exhausted |
| S4-C (no conflict reporting) | Evaluated on val (n=40); **test not run** | quota exhausted |
| S2, S3 (full), S4-A | **Planned: forward test only**; runner/logger built and tested, no entries logged yet | `evaluation/forward_logger.js`, `forward_score.*` |
| Non-determinism (3 repeats) | **Not run** (code ready) | quota |
| Evidence support / unsupported-claim rate | **Not run**: judge, CSV export and metric scripts built and tested; no judgments produced (quota) | `evaluation/evidence.js`, `evidence_metrics.py` |
| Human annotation of evidence | Planned | `results/evidence_annotation.csv` (after `export`) |
| Historical options-chain analysis; evidence score | Planned / future scope | - |

## Headline preliminary results (test 2025, see `results/table_10_1_main.md`)
Direction accuracy / macro-F1: S0 0.299 / 0.294 (n=432); S0 on the LLM subsample 0.292 / 0.290; S1 0.375 / 0.355; S3q 0.342 / 0.330
(n=120 each). Three-class chance is about 0.33, and the paired bootstrap interval for S1 vs S0 is +0.083 [+0.025, +0.142] but
cases are dependent and the interval is optimistic, so **no significance or skill is claimed**. S1-vs-S3q difference -0.033
[-0.100, +0.033]. LLM direction probabilities were *worse* than the base rate (Brier 0.712 / 0.709 vs 0.696), and high-risk
probabilities were worse than the base rate (0.186 vs 0.151). Numerical-fidelity failures: S1 5%, S3q 0%. On validation (n=40)
no LLM system beat S0. The alignment score is not predictive (hit rate 0.29 on test vs 0.38 on dev).
The legacy S0 figures in `PROGRESS.md` (31.3% accuracy) used a different rule and overlapping daily dates.

## Blocks
* Gemini free tier: 500 requests/day exhausted on 2026-12-06 (see `docs/LIMITATIONS.md`).
* Original Synopsis/Report/Presentation PDFs not available; `docs/REPORT_UPDATES.md` is based on the brief.
