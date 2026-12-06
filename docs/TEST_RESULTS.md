# Test results (report Table 9.1)

Observed on 2026-12-06 with `npm test` (all offline; yfinance and Gemini mocked or fixture-backed):
**pytest analytics 137 passed, pytest evaluation 31 passed, node server 73 passed, node evaluation 10 passed (251 total, 0 failed).**

The report's Table 9.1 was not available to me. T1 and T4-T8 follow the numbering given in the build brief; **T2 and T3
are my assumption** (pricing and historical volatility, the other pre-existing test groups). Check the numbering against
the real table.

| ID | Test | Evidence (file::test) | Observed | Status |
|---|---|---|---|---|
| T1 | Indicators (SMA/RSI/MACD) match independent manual calculations on a fixed CSV; RSI in [0,100]; MACD histogram identity | `analytics/tests/test_indicators.py::test_t1_library_matches_manual` (+ Bollinger, volume, support/resistance, momentum, hv20) | SMA within 0.01, RSI within 0.5 (Wilder seed difference), MACD within 0.5 | Pass |
| T2 (assumed) | Black-Scholes call/put vs hand/textbook values, put-call parity, Greeks vs finite differences, IV round-trip, Monte Carlo within SE | `test_blackscholes.py`, `test_greeks.py`, `test_implied_vol.py`, `test_montecarlo.py`; `results/black_scholes_reference.md` | Hull 4.7594 / 0.8086 and 10.4506 / 5.5735 reproduced to 4 dp; parity residual ~1e-15 | Pass |
| T3 (assumed) | Annualised historical volatility vs manual formula; rejects invalid prices | `test_historical_volatility.py` | matches sqrt(252)-annualised sample std | Pass |
| T4 | Invalid ticker -> clean error, no crash | `analytics/tests/test_app.py::test_t4_invalid_ticker_is_clean_error`, `test_data.py::test_t4_invalid_ticker`, `server/test/app.test.js` (proxy preserves 400) | HTTP 400 with `error` | Pass |
| T5 | Short price history rejected | `test_app.py::test_t5_short_history` | 400 "At least 50 daily prices are required." | Pass |
| T6 | sigma <= 0, T <= 0, strike <= 0, non-numeric/NaN rejected; rate 5% -> 0.05 | `test_app.py::test_t6_*`, `test_greeks.py::test_invalid_inputs_*`; client `percentToDecimal` in `client/src/api.js` | all 400; API echoes `risk_free_rate: 0.05` | Pass (client conversion verified by code review, not a JS unit test) |
| T7 | Forced agent failure (throw or timeout) preserves the other agents | `server/test/orchestrator.test.js::T7 ...` (2 tests) + acceptance test | failed agent isolated, others `completed`, report still complete | Pass |
| T8 | Every agent output satisfies the contract schema (JSON Schema, `server/schemas/agent.schema.json`) | `server/test/agents.test.js` (each agent, success and failure) and `orchestrator.test.js::T8` | all six agents + failure shapes validate | Pass |

Additional guards: point-in-time leakage (`evaluation/tests/test_protocol.py::test_bundle_is_independent_of_future_prices`),
retrieval date filtering (`analytics/tests/test_news.py`), frozen-protocol refusal (Python and Node), fidelity checker,
claim-id validation, conflict rules, resilience (retry/timeout), lazy LLM loading without an API key.

Live smoke checks (not part of `npm test`): `POST /api/report` for RELIANCE.NS with a real Gemini key returned six
completed agents and `synthesis.mode = "llm"` with both automatic checks passing (2026-12-06).
