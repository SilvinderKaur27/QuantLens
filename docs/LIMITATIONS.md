# Limitations and threats to validity

QuantLens is an educational research prototype. Nothing here is investment advice, and nothing in the repository
demonstrates predictive power, profitability, or a validated probability.

## What the outputs are not
* The 0-100 outlook score is an indicator-alignment heuristic. Its calibration study (`results/calibration.json`)
  asks whether the score maps to a hit rate better than the base rate; `calibratedProbability` is exposed only if it does
  on held-out data (see `docs/STATUS.md` for the current outcome).
* Option prices are theoretical Black-Scholes(-Merton) values with historical volatility, not market quotes and not
  implied volatility. Scenario P&L is an instantaneous revaluation of a modelled premium, not portfolio P&L.
* Fundamental rule thresholds are generic and not sector-adjusted.

## Data
* Prices come from yfinance, auto-adjusted for splits/dividends **as of download time (2026)**. Adjusted history differs
  slightly from what was visible at each past decision date (a mild look-ahead through adjustment factors).
* Indian single-stock options are physically settled; the European/BS assumption is a simplification.
* Fundamentals have no point-in-time source, so they are excluded from the historical backtest (agent returns `skipped`).
* Free news: historical items have day-level timestamps only, headline+snippet text, unknown completeness and noisy
  relevance (`docs/NEWS_SOURCES.md`). Same-day items are treated as available only from the next day. News systems are
  evaluated only in the forward test.
* The same event reported by several outlets is counted as separate events (no cross-source de-duplication of events).

## Evaluation design
* Universe: 9 large-cap NSE stocks fixed by the project before the protocol; no liquidity ranking was used to choose them
  (`results/universe_liquidity.csv` is descriptive). Not representative of the market; survivorship is possible (all are
  current index heavyweights).
* One test year (2025), 5-session decision spacing, cases correlated across tickers on the same date. Bootstrap
  intervals resample cases independently and are therefore optimistic. Every comparison is labelled **preliminary**;
  no significance is claimed.
* **The test period was not untouched.** Before this protocol, the legacy S0 momentum baseline was run on the whole 2025
  test split (`PROGRESS.md`). S0/S0m have no fitted parameters beyond dev-period quantiles, so no tuning on test occurred,
  but the period had been looked at. The frozen protocol applies to everything run from `FROZEN.json` onward.
* LLM pretraining may have seen 2022-2025 market data. Tickers, the benchmark name and dates are masked in prompts
  (`anonymize`), which reduces but cannot remove recognition (price levels remain). Forward-test results are the
  leak-free evidence for LLM systems.
* LLM systems run on a fixed, seeded, ticker-stratified subsample of the test set because of free-tier rate limits
  (15 requests/minute). A matched-subsample S0 row is reported for like-for-like comparison. Temperature is 0 but outputs
  are not guaranteed deterministic; repeats measure disagreement.
* The evidence-support evaluation uses an automated LLM judge as a proxy; it is not human annotation. A CSV for human
  labelling is provided and the scripts recompute metrics from human labels.
* The numerical-fidelity check accepts a number if it matches an input value at the precision the narrative uses, so
  low-precision integers match more easily than long decimals. It checks numbers, not the correctness of the reasoning.
* Hash-based freeze: `results/cases/*.jsonl` are regenerated deterministically from the local price CSVs; a different
  pandas/pandas-ta version could change floating-point output and fail verification (which is the intended behaviour).

## Engineering
* Free-tier Gemini quotas and yfinance rate limits can make runs slow or partial; failures are recorded, never imputed.
* The Chroma default embedding model downloads on first use; tests use a hash embedding instead.

## Run completeness (2026-12-06)
The Gemini free tier allows 15 requests/minute and 500 requests/day for the model used. The daily limit was exhausted during
the test run: S1 and S3q finished (120 cases each), S4-B reached 75/120, S4-C, the 3-repeat non-determinism run and the LLM
evidence judge did not run. Nothing was imputed for them.
