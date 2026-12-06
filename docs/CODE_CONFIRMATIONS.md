# Code confirmations (SCOPE.md Section 6 / Report Appendix D)

Each answer is read from the code as of this commit, with the file to check. Nothing here is a measured result.

## 1. RSI smoothing: Wilder or simple?
**Wilder.** `analytics/indicators.py` calls `pandas_ta.rsi(close, length=14)`. The installed `pandas_ta.rsi` defaults
to `mamode="rma"` (Wilder's running moving average, alpha = 1/14, adjust=False). `analytics/requirements.txt` does not
list TA-Lib; if TA-Lib were installed, pandas-ta would delegate to it, which is also Wilder. Verified by
`test_indicators.py::test_t1_library_matches_manual`, which agrees with an independent pandas `ewm` implementation to
within 0.5 RSI points (the difference is the seed of the recursion).

## 2. EMA initialisation for MACD
`pandas_ta.macd(close, fast=12, slow=26, signal=9)` builds EMAs with `pandas_ta.ema`, whose default is `presma=True`
and `adjust=False`: the first EMA value is seeded with the simple average of the first `length` closes (the TA-Lib
convention), then the recursive form `ema_t = alpha*x_t + (1-alpha)*ema_(t-1)`, `alpha = 2/(length+1)`. The signal line is
a 9-period EMA of the MACD line; histogram = MACD - signal. Differences from an unseeded `ewm` are within the 0.5
tolerance used in the T1 test.

## 3. Adjusted or raw closes
**Adjusted.** `analytics/data.py` requests yfinance history with `auto_adjust=True`, for live and historical data. No
unadjusted series is kept, so prices are not point-in-time as originally quoted (see `docs/LIMITATIONS.md`).

## 4. Time-to-expiry convention
`T = days / 365` (calendar days) in `analytics/app.py` (`/options`, `/impliedvol`) and `blackscholes.py`. Historical
volatility is annualised with `sqrt(252)` (`analytics/historical_volatility.py`, window = last 126 sessions for the options
route, `HV_WINDOW_SESSIONS`). This mixed convention is kept deliberately and is stated in every `/options` response
(`assumptions.time_convention`).

## 5. Theta scaling
`blackscholes.theta()` returns **per calendar day**: annual theta divided by 365. Reference check (`test_greeks.py::
test_t3_report_reference_greeks`): S=K=100, T=1, r=0.05, sigma=0.2 gives call theta -6.414 per year = -0.0176 per day.
Vega is per 1.00 of volatility (divide by 100 for one volatility point); Rho is per 1.00 of rate.

## 6. Exact Confidence Outlook score formula
`analytics/confidence.py::classify_outlook` (rule written in `docs/CONFIDENCE_RULE.md`). Up to three votes:
price vs SMA50, RSI14 (>= 55 bullish, <= 45 bearish, otherwise neutral; out-of-range RSI casts no vote), MACD histogram
sign (falls back to MACD line vs signal). With `n` votes cast, `B` bullish, `R` bearish, `N` neutral:
* `n < 2`: label Neutral, score `null`.
* `B >= 2` and `B > R`: Bullish, `raw = B / 3 * 100`; `R >= 2` and `R > B`: Bearish, `raw = R / 3 * 100`.
* otherwise Neutral, `raw = (N + 2*min(B, R)) / 3 * 100`.
* `score = clamp(floor(raw + 0.5), 0, 100)` (JavaScript `Math.round` semantics).
The denominator is always the expected 3 signals, so a missing indicator lowers the score. It is an indicator-alignment
score, not a probability; `calibratedProbability` is withheld because calibration did not beat the base rate
(`results/calibration.json`).

## 7. Full list of API routes
**Express (port 5000), `server/app.js`:**
GET `/api/health`, `/api/analytics-health`, `/api/stock/:ticker`, `/api/trend/:ticker`, `/api/outlook/:ticker`,
`/api/prices/:ticker`, `/api/options-chain/:ticker`, `/api/fundamentals/:ticker`, `/api/news/:ticker`,
`/api/market-risk/:ticker`, `/api/options/:ticker`, `/api/watchlist`, `/api/backtest/summary`, `/api/calibration`,
`/api/reports`, `/api/reports/:id`, `/api/evidence/:reportId`;
POST `/api/agents/run` (legacy shape), `/api/report` (structured report), `/api/explain`, `/api/analyze`, `/api/watchlist`;
DELETE `/api/watchlist/:ticker`.
**Flask (port 5001), `analytics/app.py`:** GET `/health`, `/prices`, `/trend`, `/outlook`, `/marketrisk`, `/options`,
`/fundamentals`, `/news`, `/optionschain`, `/impliedvol`.

**Reconciliation:** the Report's `POST /api/analysis/run` does not exist in the code. The real routes are
`POST /api/agents/run` (kept for the old UI shape: agents plus a synthesis entry) and `POST /api/report` (six agents,
conflicts, synthesis, uncertainty). Examples are in `docs/API.md`.
