# Test results (Report Table 9.1, numbering per `docs/SCOPE.md` Section 5)

Observed on 2026-12-06 with `npm test` (offline; yfinance and Gemini mocked or fixture-backed):
**pytest analytics 138 passed, pytest evaluation 31 passed, node server 75 passed, node evaluation 10 passed
(254 total, 0 failed).**

The earlier version of this file used a guessed numbering for T2-T6; that was wrong and is replaced below.

| ID | Report test | Evidence (file::test) | Observed | Status |
|---|---|---|---|---|
| T1 | SMA/RSI/MACD vs independent reference | `analytics/tests/test_indicators.py::test_t1_library_matches_manual` (+ Bollinger, volume, support/resistance, momentum, hv20) | SMA within 0.01; RSI and MACD within 0.5 of an independent ewm implementation (Wilder seed difference); RSI in [0,100]; histogram = MACD - signal | Pass |
| T2 | Black-Scholes S=K=100, T=1, r=0.05, sigma=0.2: C=10.4506, P=5.5735, parity 4.8771 | `test_blackscholes.py::test_one_year_textbook_example`, put-call parity tests; `results/black_scholes_reference.md` (`evaluation/reference_check.py`) | 10.4506 / 5.5735 reproduced to 4 dp; parity residual ~1e-15 (C-P = 4.8771) | Pass |
| T3 | Delta call 0.6368 / put -0.3632; call Theta -6.414/yr (-0.0176/day); finite-difference agreement | `test_greeks.py::test_t3_report_reference_greeks` (new, T=1) and `test_greeks_match_finite_differences` (T=0.25) | Delta 0.6368 / -0.3632 (abs 5e-5); Theta -6.414 per year, -0.0176 per day (calendar-day scaling); delta and theta match central finite differences | Pass |
| T4 | Invalid ticker / short history | `test_app.py::test_t4_invalid_ticker_is_clean_error`, `test_t5_short_history`; `test_data.py::test_t4_invalid_ticker`; `server/test/app.test.js` (proxy keeps 400) | HTTP 400 with `error`; "At least 50 daily prices are required." | Pass |
| T5 | sigma <= 0 or T <= 0 | `test_app.py::test_t6_non_positive_inputs_rejected` (strike/days/NaN), `test_greeks.py` invalid-input tests | all HTTP 400 / ValueError | Pass |
| T6 | Rate typed as 5 % reaches the backend as 0.05 | `test_app.py::test_t6_rate_decimal_is_echoed` (API echoes 0.05); **new** `server/test/rate.test.js` (`percentToDecimal(5) === 0.05`, then `/api/report` and `/api/options` hand `rate: 0.05` to the analytics service) | passes; the converter now lives in `client/src/rate.js` (re-exported by `api.js`) so it can be unit tested without a browser | Pass (the dashboard form wiring itself is by code review, not a browser test) |
| T7 | Orchestrator with one failing agent keeps the others | `server/test/orchestrator.test.js::T7 ...` (throw and timeout) | failed agent isolated, others `completed`, report complete | Pass |
| T8 | Agent contract fields | `server/test/agents.test.js`, `orchestrator.test.js::T8` (JSON Schema `server/schemas/agent.schema.json`) | all six agents plus failure shapes validate | Pass |
| T9 | Confidence Outlook with a missing indicator: score lowered or withheld, warning shown | `analytics/tests/test_confidence.py::test_rsi_out_of_range_ignored`, `test_too_few_indicators_gives_null_score`, `test_two_neutral_one_bullish_is_neutral_67`, `test_uncertainty_components_are_separate` | one indicator missing: score is computed over the fixed denominator 3 (two bullish votes of three -> 67, not 100); fewer than two usable indicators: score `null` with detail "Insufficient indicator data to classify the outlook reliably." | **Partial**: lowered/withheld is tested; a dedicated warning is only the `detail` text when withheld plus `signalsAvailable` and `dataCompleteness` fields (nothing flags the single-missing-indicator case explicitly) |

Additional guards: point-in-time leakage (`evaluation/tests/test_protocol.py::test_bundle_is_independent_of_future_prices`),
retrieval date filtering (`test_news.py`), frozen-protocol refusal (Python and Node), fidelity checker, claim-id
validation, conflict rules, resilience (retry/timeout), lazy LLM loading without an API key.

Live smoke check (not part of `npm test`; details in `docs/HANDOFF.md` section 8): valid ticker RELIANCE.NS with the LLM disabled returned the six-agent structured report in 0.6 s; with the LLM enabled and the Gemini quota exhausted it did not return within 500 s; an invalid ticker returned a clean HTTP 400 after a pre-check fix made during this smoke test.

Legacy: `server/evaluation/runBenchmark.js` and `server/evaluation/results/` are a pre-protocol latency/completeness
comparison; they are not test results and must not be cited.
