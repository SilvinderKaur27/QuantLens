# QuantLens Research Record

**Document purpose.** This file records the research work that can be verified from the current source code, saved datasets, benchmark output, and project notes. It separates completed work from prototypes and plans. It is not a literature review: no external research citations or evidence of novelty are present in the repository, so none are claimed here.

## 1. Research Overview

QuantLens is an educational financial-intelligence and options decision-support project. Its live application combines historical market indicators, theoretical Black–Scholes option outputs, rule-based agent findings, and an optional Gemini explanation. The research pipeline separately turns downloaded daily market data into historical features, outcome labels, chronological datasets, and a quantitative baseline.

The research motivation recorded in `PROJECT_CONTEXT.md` is to investigate whether combining deterministic financial calculations with language-model interpretation and specialist-agent analysis can make risk assessments more useful and evidence-aware. The research pipeline currently supports quantitative baseline work and a small single-LLM validation pilot. It does not yet establish that AI or agents improve risk assessment.

**Financial intelligence versus price prediction.** In this project, financial intelligence means organizing and interpreting supplied indicators, modeled option sensitivities, and (in future work) sourced events. A prediction is a time-bounded classification or probability estimate evaluated against a future outcome. Live explanatory text and indicator-alignment scores are not validated forecasts. The S1 benchmark asks an LLM for future direction and high-risk probabilities, but these outputs are not calibrated and its pilot is too small for performance conclusions.

**Scope.** The checked-in research universe contains nine NSE-listed equities and the `^NSEI` index. Data are daily, adjusted OHLCV from yfinance, with a common-date closing-price panel used for engineered features. Direction and risk outcomes cover five future common observations. The current target labels are operational definitions chosen in code; they are not universal definitions of direction or risk.

**Boundaries.** No historical dated-news corpus, options-chain history, implied-volatility history, open-interest history, trading simulation, transaction-cost model, or validated investment recommendation system is present. Live Black–Scholes outputs are theoretical calculations and do not provide historical options-market evidence.

## 2. Research Questions

The repository’s current `PROJECT_CONTEXT.md` describes the relevant planned comparisons and metrics, but does **not** state the following three questions verbatim. They are therefore treated here as proposed research questions consistent with that plan, not as questions already tested.

1. **RQ1:** Does event-aware, dated and source-supported news improve risk assessment beyond sentiment? This is not yet testable from the repository: no historical news data or news-analysis system is present.
2. **RQ2:** Do specialist agents improve evidence support and risk identification compared with one LLM receiving the same inputs? S1 is a small single-LLM pilot. A live multi-agent endpoint exists, but there is no controlled S1-versus-S3 research comparison or evidence-support evaluation.
3. **RQ3:** Can the system identify conflicting signals and express calibrated confidence? The live rule-based synthesis agent counts signal phrases and flags mixed signals, but probability calibration has not been implemented or evaluated. The browser’s indicator-alignment score is explicitly heuristic, not a probability.

These questions remain open. No result in this repository supports an affirmative answer to any of them.

## 3. Experimental Design

The S0–S4 design is documented in `PROJECT_CONTEXT.md`. The status below reflects the source and result files present now.

| System | Intended design | Current status |
|---|---|---|
| **S0** | Fixed quantitative rules using trailing momentum and historical volatility. | **Implemented and evaluated** on the 2025 test split by `analytics/run_s0_baseline.py`; predictions are saved. The script’s required `scikit-learn` dependency is absent from `analytics/requirements.txt`, which limits clean-environment reproduction. |
| **S1** | One LLM receives quantitative features and returns direction probabilities, a high-risk probability, and reasoning. | **Partially implemented.** `server/ai.js` defines a structured Gemini call; `server/benchmark/runS1.js` runs at most 20 validation rows and `s1_validation_predictions.csv` contains a 20-row pilot. No full validation or test evaluation, metric calculation, prompt freeze, or calibration is implemented. |
| **S2** | One LLM receives the same quantitative inputs plus dated financial news. | **Planned.** No news collection, historical news store, dated retrieval, source verification, or S2 runner is present. |
| **S3** | Structured multi-agent analysis receives the same quantitative and news inputs as S1/S2. | **Partially implemented as a live prototype; not implemented as a research benchmark.** The live `/api/analyze` flow can run five agents, but it does not use historical dataset rows or dated news, and it has not been compared on identical observations with S1. |
| **S4** | Ablations remove selected agents or information components. | **Planned.** No ablation runner or results are present. |

For a valid comparison, each evaluated system must receive the same decision dates, instruments, inputs available at that decision time, and labels. Model, prompt, time cut-off, failures, and costs should be recorded. The current S1 output does not record the prompt version, model identifier, input feature values, or request timestamp per row, so the current pilot is not fully reproducible.

## 4. Historical Data Collection

### Source and collection code

`analytics/download_historical.py` calls `get_historical_stock_data` in `analytics/data.py`. The downloader requests yfinance daily history from `2020-01-01` through `2026-01-01`; yfinance’s `end` parameter is exclusive, so the stored raw files cover dates through `2025-12-31`. `auto_adjust=True` is set. The retained fields are `Open`, `High`, `Low`, `Close`, and `Volume`. Thus the OHLC values are adjusted by yfinance rather than a separate unadjusted-price series; the exact data vintage is not archived.

### Instruments and raw files

The ten instruments in `analytics/download_historical.py` and present as raw CSV files are:

- `RELIANCE.NS`, `TCS.NS`, `INFY.NS`, `HDFCBANK.NS`, `ICICIBANK.NS`, `SBIN.NS`, `ITC.NS`, `LT.NS`, `BHARTIARTL.NS`, and `^NSEI`.

They are stored under `analytics/data/historical/` with dots in equity tickers replaced by underscores and the requested dates in filenames, for example `RELIANCE_NS_20200101_20260101.csv`. Current raw files contain 1,487 rows for each of the nine equities and 1,486 for `^NSEI`; all span `2020-01-01` to `2025-12-31`.

### Frequency, alignment, and resulting files

The collection interval is one day. `analytics/prepare_dataset.py` concatenates the raw close series and drops every date that is missing for any instrument. The resulting `combined_close_prices.csv` is a complete-case, common-date panel with 1,486 dates. The date `2020-11-14` appears in the nine equity files and is absent from the `^NSEI` file, so it is excluded from the common-date panel. `analytics/validate_historical.py` is intended to report this date alignment difference.

The raw and derived files share `analytics/data/historical/`. Principal derived files are `combined_close_prices.csv`, `daily_returns.csv`, `rolling_historical_volatility.csv`, `five_session_forward_returns.csv`, `five_session_outcome_labels.csv`, `five_session_realized_volatility.csv`, `high_risk_labels.csv`, `high_risk_thresholds.csv`, `research_dataset.csv`, the three split files, and `s0_predictions.csv`.

### Data limitations

The sample is limited to nine selected equities and one index, all from the Indian market; the index is treated as an instrument row group in the same panel as equities. It does not represent the full exchange or a time-varying index universe. The source is third-party yfinance data, not an exchange-archived, point-in-time dataset. The historical files do not preserve retrieval timestamps, raw versus adjusted alternatives, or data revisions. Although prices are auto-adjusted, no separate corporate-action audit or point-in-time adjustment check is documented. Ticker selection and present-day survivorship may affect representativeness. No dated news or historical option-chain observations are included.

## 5. Data Validation and Preprocessing

`analytics/validate_historical.py` checks raw CSVs for missing values in the five required OHLCV fields, duplicate dates, non-positive OHLC prices, negative volume, inconsistent high/low relationships, and differences between instrument date sets. It prints the checks and returns date sets; it does not save a validation report. `analytics/data.py` also sorts downloaded observations, rejects duplicate dates, drops rows missing OHLC fields, and checks that required fields exist. It does not enforce the full OHLC, volume, or date-alignment checks itself.

The current raw files were inspected against the conditions above: no missing required cells, duplicate dates, non-positive prices, negative volume, or inconsistent OHLC relationships were found. The one calendar difference is `2020-11-14` in the equities versus `^NSEI`, as detailed in Section 4. Because the validation script does not persist its output, future reproduction should save a dated validation report.

The project notes report one differing calendar date but do not give its date; the current raw files establish that it is `2020-11-14` and that `^NSEI` is the file without it. The common-date join removes it rather than imputing or forward-filling a value. No other specific anomaly is documented.

`analytics/validate_s0_data.py` checks required research columns, missing values, duplicate ticker/date pairs, and date ranges in the three split CSVs. These are print-based checks, not assertions that stop execution on every reported condition. `analytics/build_research_dataset.py` removes rows missing a historical-volatility feature or any required outcome. The 1,462 retained rows per ticker therefore represent rows with both a usable feature and all required forward outcomes, not all raw market dates.

## 6. Feature Engineering

Let (P_t) denote the adjusted closing price on common-panel observation (t), and let (N) denote the annualization convention of 252 trading sessions.

### Daily simple return

Implemented in `analytics/calculate_returns.py` using pandas `pct_change`:

\[
r_t = \frac{P_t}{P_{t-1}} - 1.
\]

Here (r_t) is the close-to-close simple return from the preceding common-panel observation to (t). The first row has no prior close and is dropped. This return series is distinct from the log returns used inside the historical-volatility function.

### Five-session trailing momentum

Implemented in the calculation inside `analytics/run_s0_baseline.py`, and independently in `server/benchmark/runS1.js`:

\[
m_{t,5} = \frac{P_t}{P_{t-5}} - 1.
\]

The numerator is the current decision-date close and the denominator is the close five common-panel observations earlier. This describes the prior five-session price change; it is not the five-session forward target. In S1, the server recomputes this value from `combined_close_prices.csv` for the validation row.

### Rolling 20-session annualized historical volatility

Implemented in `analytics/historical_volatility.py` and applied by `analytics/generate_volatility_dataset.py` with `WINDOW = 20`. For the 20 closing prices ending at (t), the code first forms 19 log returns:

\[
\ell_i = \ln\left(\frac{P_i}{P_{i-1}}\right), \qquad i=1,\ldots,19.
\]

It then computes sample standard deviation (denominator (19-1)) and annualizes:

\[
HV_t = \sqrt{252}\;\sqrt{\frac{1}{18}\sum_{i=1}^{19}(\ell_i-\bar\ell)^2}.
\]

Here (̄\ell) is the mean of those 19 log returns. The code’s window length is 20 prices, not 20 returns; the first 19 common-panel dates cannot produce a rolling value. This is a trailing feature that includes the decision-date close. The 252-session convention is explicitly coded.

### Live indicators are separate from the historical research features

`analytics/get_trend.py` computes SMA(50), RSI(14), and MACD(12, 26, 9) for the live service using pandas-ta. Those indicators are not columns in `research_dataset.csv` and are not passed to S1. The live service’s RSI/MACD implementation should not be conflated with the historical benchmark feature set.

## 7. Target Variable Construction

### Five-session forward return and direction label

`analytics/generate_forward_outcomes.py` shifts the common-panel price series by (-5):

\[
R_{t,5} = \frac{P_{t+5}}{P_t} - 1.
\]

The label is `Bullish` if (R_{t,5}>0.01), `Bearish` if (R_{t,5}<-0.01), and `Neutral` otherwise, including both threshold boundaries. The last five dates lack a complete forward price and remain missing.

### Five-session future realized volatility and high-risk label

`analytics/generate_risk_labels.py` takes the next five daily **simple** returns, (r_{t+1},\ldots,r_{t+5}), computes their sample standard deviation (with (ddof=1)), and annualizes:

\[
RV_{t,5} = \sqrt{252}\;s(r_{t+1},r_{t+2},r_{t+3},r_{t+4},r_{t+5}).
\]

For each instrument (j), the target threshold (q^{RV}_{j,0.75}) is the 75th percentile of that instrument’s training-period (RV_{t,5}) values. The script limits threshold dates to 2022–2023 and ends at the sixth-from-last training date so that all five future returns used for a threshold observation remain in the training period. The outcome is `high_risk_label = 1` only when (RV_{t,5}>q^{RV}_{j,0.75}); equality is labeled 0. The code stores the thresholds in `high_risk_thresholds.csv`.

### Do not conflate the feature threshold with the outcome threshold

The target threshold above is based on **future five-session realized volatility**. S0 instead calculates a separate per-instrument 75th percentile of the **trailing historical_volatility feature** from `train_dataset.csv`, then predicts high risk when current trailing historical volatility exceeds that feature threshold. S1 likewise computes a training quantile of `historical_volatility` and sends it as an input feature. That historical-volatility cutoff is not the same quantity as the future-realized-volatility cutoff that generated `high_risk_label`. The S1 prompt does not give the model the target (q^{RV}_{j,0.75}) or otherwise fully formalize the high-risk outcome threshold. This is a task-definition mismatch to resolve before interpreting S1 risk probabilities.

### Future-information boundary

Feature values at date (t) use closes no later than (t); labels deliberately use observations after (t). `analytics/create_splits.py` filters by calendar period and removes each instrument’s last five rows inside each period. This prevents the retained label windows from crossing the train/validation/test boundary. The first split rows retain lookback information because features were engineered over the continuous historical panel before splitting; earlier-period observations are valid past context. The target columns must never be supplied as model inputs.

The S1 runner constructs the Gemini input explicitly from ticker, recomputed trailing momentum, current historical volatility, and the training-derived historical-volatility feature threshold. It does not include the row’s `direction_label`, `high_risk_label`, `forward_return_5d`, or `realized_volatility_5d` in the Gemini request. It does append actual labels to the local output CSV after obtaining the prediction for evaluation. The benchmark prompt has no explicit decision-date field, so the input is not a fully timestamped point-in-time request; this and the model’s general pretrained knowledge should be controlled and recorded in a larger experiment.

## 8. Dataset Construction and Chronological Splitting

`analytics/build_research_dataset.py` joins the aligned price, return, volatility, forward-return, direction, realized-volatility, and risk-label series by date and instrument. It drops rows missing the historical-volatility feature or any required outcome. `analytics/create_splits.py` then sorts by instrument/date, selects calendar years, and removes the final five rows per instrument in each period.

| File | Rows | Instruments | Per-instrument rows | Stored date range |
|---|---:|---:|---:|---|
| `research_dataset.csv` | 14,620 | 10 | 1,462 | 2020-01-28–2025-12-23 |
| `train_dataset.csv` | 4,880 | 10 | 488 | 2022-01-03–2023-12-21 |
| `validation_dataset.csv` | 2,410 | 10 | 241 | 2024-01-01–2024-12-23 |
| `test_dataset.csv` | 2,390 | 10 | 239 | 2025-01-01–2025-12-16 |

Dates are common-panel dates; each date range is shared across the ten instruments. The master starts on 2020-01-28 because a 20-price rolling volatility is not available before then. The split files use 2022–2023 for training, 2024 for validation, and 2025 for test; 2020–2021 observations contribute historical lookback but are not in a split. Split ending dates precede the full calendar-year ends because rows without complete outcomes are dropped and five more rows per period are removed to prevent horizon overlap.

The observed master direction counts are Bullish 5,977; Bearish 4,570; Neutral 4,073. The observed high-risk counts are 9,922 normal (`0.0`) and 4,698 high (`1.0`). The latter differ from the figures in `PROJECT_CONTEXT.md` and `PROGRESS.md`; use the current CSV counts unless the labels or files are regenerated and reconciled.

Chronological splitting is appropriate for this time-ordered task because training must precede validation and test observations. A random split could place overlapping or adjacent market regimes in both train and test and would not represent forward use. The implementation’s five-row within-period removal addresses five-session label windows; all splits still share the same instruments and broad market history, so their observations are not independent samples.

## 9. S0 — Quantitative Baseline

`analytics/run_s0_baseline.py` loads the train/test files and the combined close-price panel. It calculates trailing five-session price momentum, merges it onto test rows by date and ticker, and applies fixed direction thresholds: above +1% is Bullish, below −1% is Bearish, and otherwise Neutral. These thresholds match the direction label cutoffs, but use past rather than future returns.

For risk prediction, S0 calculates the 75th percentile of each instrument’s **training-set trailing `historical_volatility`** and labels a test row high risk if that feature is above the cutoff. Actual test labels, in contrast, are based on future five-session realized volatility and its training-period target threshold (Section 7). The script reports direction accuracy, macro-F1, a classification report and confusion matrix, plus binary high-risk precision, recall, F1, and a confusion matrix. It saves the merged test predictions to `analytics/data/historical/s0_predictions.csv`.

`PROGRESS.md` records these S0 results for the 2025 test file:

| Task | Metric | Recorded result |
|---|---|---:|
| Direction | Accuracy | 31.30% |
| Direction | Macro F1 | 30.98% |
| High risk | Precision | 25.53% |
| High risk | Recall | 25.94% |
| High risk | F1 | 25.73% |

The test set contains 867 Neutral labels of 2,390, giving 36.28% accuracy for a constant-`Neutral` direction baseline. This accuracy comparator is not a complete benchmark; macro-F1 and class-wise metrics are needed given class imbalance. The S0 accuracy is below that constant baseline. These are preliminary fixed-rule results, not evidence that QuantLens performs well or that any AI system improves on S0. The recorded metrics in `PROGRESS.md` were independently recomputed from all 2,390 rows in `s0_predictions.csv` during this audit and match to the displayed precision. No separate machine-readable metrics report is present.

## 10. S1 — Single LLM Benchmark

### Purpose and input

S1 is intended to establish a single-LLM comparison point before testing news or multi-agent variants. `server/benchmark/runS1.js` reads training and validation datasets plus `combined_close_prices.csv`. For each selected validation row it supplies `askBenchmarkAI` in `server/ai.js` with:

- `ticker`;
- `momentum_5d`, recomputed as (P_t/P_{t-5}-1);
- `historical_volatility` for the row;
- `historical_volatility_threshold`, the per-instrument 75th percentile of the training rows’ historical-volatility feature, linearly interpolated at rank (0.75(n-1)).

The S1 request deliberately omits date, OHLCV history, SMA/RSI/MACD, future returns, future realized volatility, actual direction/risk labels, news, and options data. Actual labels are used only in the post-response CSV record. The system prompt tells Gemini to classify the next five-session direction and estimate a five-session high-risk probability using only supplied features. Because no decision date is passed and no archived Gemini model/prompt/request record is stored per row, historical point-in-time reproducibility is incomplete.

### Gemini response and validation

The function uses the configured Gemini model, defaulting in source to `gemini-3.5-flash-lite`, and requests JSON with exactly these fields:

- `direction`: one of `Bullish`, `Bearish`, or `Neutral`;
- `direction_probabilities`: numeric probabilities for all three classes;
- `high_risk_probability`: a numeric probability;
- `reasoning`: a string.

`server/ai.js` checks the direction enum, that each direction probability is finite and in ([0,1]), that the three probabilities sum to within 0.01 of one, that the risk probability is finite and in ([0,1]), and that reasoning is a string. It does not require `direction` to equal the largest of the three probabilities. It does not test calibration. The prompt itself says probabilities are not statistically calibrated.

The runner catches a per-observation error, records a failed row, writes results after each processed observation, and continues. There is a fixed 1,200 ms delay between calls, but no explicit retry policy, request timeout, adaptive rate limiter, or API cost accounting. This delay is a throttle attempt, not a verified rate-limit implementation. “Resume” is limited: existing `ticker_Date` keys are skipped, including failed rows, but the loop always considers only the first `MAX_OBSERVATIONS` validation rows. It will not automatically advance to later observations after those first 20 are present.

### Output

The output path is `server/benchmark/results/s1_validation_predictions.csv`. Its columns are `Date`, `ticker`, `predicted_direction`, `bullish_probability`, `bearish_probability`, `neutral_probability`, `high_risk_probability`, `reasoning`, `actual_direction`, `actual_high_risk`, `status`, and `error`. It stores labels for evaluation, but not the input features, prompt/model version, request time, or raw API response.

## 11. S1 Preliminary Pilot

The checked-in `server/benchmark/results/s1_validation_predictions.csv` contains 20 rows, all with `status=success`. They are all `BHARTIARTL_NS`, from 2024-01-01 through 2024-01-29. All 20 predicted directions are Bullish; actual directions are 16 Bullish, 3 Bearish, and 1 Neutral. Actual high-risk labels comprise 9 positive and 11 negative rows. The high-risk probabilities range from 0.15 to 0.55. Nineteen rows share direction probabilities (Bullish 0.45, Bearish 0.25, Neutral 0.30); one row has (0.55, 0.20, 0.25).

This is a small, single-instrument, contiguous early-validation pilot, not a representative evaluation of S1. It does not cover all instruments, does not use stratified sampling, and has no S1 metric report. No statistically meaningful performance claim should be calculated or inferred from this sample. The 0.15–0.55 range in the stored CSV corrects the approximate 0.15–0.20 range stated in the task context.

## 12. Evaluation Methodology

The project notes propose the following metrics. Their **implementation status** matters:

| Metric or check | Status in repository |
|---|---|
| Direction accuracy and macro-F1 | Calculated by the S0 script. Not calculated for S1 pilot. |
| Per-class precision/recall and confusion matrix | Printed by the S0 script. Not implemented for S1. |
| High-risk precision, recall, F1, confusion matrix | Calculated by the S0 script. Not calculated for S1. |
| Brier score, log loss, calibration curve/error | Planned only. S1 stores probabilities, but no calibration or proper scoring code is present. The model explicitly disclaims calibrated probabilities. |
| Evidence support, unsupported-claim rate, source verification | Planned only; no historical news, citation capture, annotation protocol, or scoring script is present. |
| Latency | The unrelated live comparison under `server/evaluation/` records API latency; it is not the S1 historical benchmark. `runS1.js` records no latency. |
| API cost | Not implemented or recorded. |
| Failure rate | `runS1.js` records row status and error, but there is no aggregate S1 failure-rate analysis. The pilot file currently has zero failed rows. |
| Numerical correctness | No S1 evaluator compares generated text/probabilities to a numeric oracle beyond schema and probability-range checks. |

For a future comparison, all systems should be evaluated on the same frozen test rows. Direction is a three-class problem; macro-F1 and per-class metrics should accompany accuracy. High-risk evaluation should use the binary future-volatility label and report class prevalence. Brier score and log loss are appropriate only for probabilities matched to the exact evaluated outcome definition; calibration must be assessed on validation data before final test reporting. Evidence quality requires a defined annotation rubric and source records. Latency and cost should include failures and use consistent timing boundaries.

## 13. Research Limitations

- **Instrument coverage:** nine selected equities plus one index are a small, non-random subset; one index does not represent all market segments.
- **Data source and revisions:** yfinance is an external data source, and the stored data are auto-adjusted. No retrieval timestamp, immutable data snapshot hash, or source validation record is persisted.
- **Date alignment:** the common panel discards `2020-11-14` because the index lacks that date. All engineered “sessions” refer to this shared calendar, not a separately verified exchange calendar for every instrument.
- **No historical news:** RQ1 and the S2 design cannot be tested without archived, timestamped, sourced news and point-in-time retrieval rules.
- **No historical options data:** live theoretical Black–Scholes outputs do not support historical options-chain, implied-volatility, or open-interest research.
- **Target choices:** the ±1% direction cutoffs, five-session horizon, 252-session annualization, 20-price volatility window, and 75th-percentile risk threshold are code-defined choices, not validated universal cutoffs.
- **Different volatility quantities:** trailing feature volatility uses log returns over 20 prices; the future risk target uses five daily simple returns. They are not directly interchangeable. S0/S1 predictor cutoffs use trailing historical volatility, while the positive risk label uses a separate future-realized-volatility cutoff.
- **S1 pilot and model:** the pilot covers one ticker and 20 consecutive observations. Gemini outputs may vary with model version or service behavior; model identifier, prompt snapshot, raw request, and timestamp are not stored with each row. Probabilities are uncalibrated.
- **Potential survivorship and adjustment effects:** the fixed ticker list and current yfinance history do not reconstruct historical membership or archived corporate-action adjustment vintages.
- **Market regimes and dependence:** a single 2025 test year cannot establish generalization across regimes. Repeated dates across assets and overlapping five-session horizons make rows dependent, so naive confidence intervals would overstate effective sample size.
- **No trading evaluation:** the code measures classification labels, not portfolio return, transaction costs, liquidity, slippage, or execution feasibility.

## 14. Current Project Status

| Component | Status | Relevant files | Notes |
|---|---|---|---|
| Historical daily data retrieval | Completed for checked-in files | `analytics/download_historical.py`, `analytics/data.py`, `analytics/data/historical/*_20200101_20260101.csv` | Ten raw files; yfinance; auto-adjusted OHLCV. |
| Historical validation | Partially completed | `analytics/validate_historical.py`, `analytics/validate_s0_data.py` | Checks exist and current raw data were inspected; output is not persisted. Validator scans every CSV in the folder, which now also contains derived files without OHLCV and can fail if rerun against the populated directory. |
| Features and outcomes | Completed in code and saved data | `calculate_returns.py`, `generate_volatility_dataset.py`, `generate_forward_outcomes.py`, `generate_risk_labels.py` | Formula distinctions and threshold mismatch are described in Sections 6–7. |
| Master dataset and chronological splits | Completed | `build_research_dataset.py`, `create_splits.py`, four dataset CSVs | Counts and ranges verified from current files. |
| S0 quantitative baseline | Completed, preliminary | `run_s0_baseline.py`, `s0_predictions.csv`, `PROGRESS.md` | Metrics are recorded in progress notes; dependency manifest lacks scikit-learn. |
| S1 single-LLM benchmark | Partially completed | `server/ai.js`, `server/benchmark/runS1.js`, `server/benchmark/testS1.js`, pilot CSV | 20-row validation pilot only; no evaluation metrics or full validation run. `csv-parse` is required in source but absent from `server/package.json` and lockfile. |
| Live specialist-agent API | Partially completed | `server/orchestrator/runAnalysis.js`, `server/agents/*.js`, `server/index.js` | Five agents including a rule-based synthesis exist in the current live path. This is not the historical S3 experiment. |
| S2 dated news | Planned / not implemented | `PROJECT_CONTEXT.md` | No news collection or retrieval code/data. |
| S3 controlled research comparison | Planned / not implemented | `PROJECT_CONTEXT.md`; live agents are separate | No identical-row experimental runner or results. |
| S4 ablations | Planned / not implemented | `PROJECT_CONTEXT.md` | No ablation code/results. |
| Probability calibration and evidence evaluation | Planned / not implemented | `PROJECT_CONTEXT.md`, `PROGRESS.md` | No scripts, labels, or annotation data. |

### Repository-note contradictions

- `PROJECT_CONTEXT.md` and `PROGRESS.md` report 9,904 normal-risk and 4,716 high-risk master observations. The checked-in `research_dataset.csv` instead contains 9,922 normal and 4,698 high-risk rows. Direction counts and total observations match.
- `PROJECT_CONTEXT.md` says S0 execution is “not yet confirmed” and the next priorities include implementing S0. `PROGRESS.md` later records S0 as implemented/evaluated and includes metrics; `run_s0_baseline.py` and `s0_predictions.csv` are present. The latter status is consistent with the current artifacts, though the metrics are not separately saved as a machine-readable report.
- `PROGRESS.md` has both a milestone saying S0–S4 implementation is the next major milestone and a later S0 results section. This is a stale-status contradiction; S0 is implemented, while S1 is only a 20-row pilot and S2–S4 research benchmarks are not implemented.
- The exact three RQs in Section 2 are not stated verbatim in `PROJECT_CONTEXT.md`; they are a proposed framing, not a previously approved or completed study protocol.

## 15. Next Research Steps

1. **Reconcile data and methodology first.** Recompute and update the risk-label counts in project notes; document the target and feature thresholds separately; save validation output; and decide how to record data versions and request timestamps.
2. **Repair reproducibility gaps without changing the study design silently.** Add the required `scikit-learn` and `csv-parse` dependencies to the appropriate manifests in a later code task; make validation scripts target raw files explicitly; record exact commands, package versions, prompt, model, inputs, and timestamps.
3. **Inspect current S1 behavior before scaling.** Review its output consistency and errors, define the precise high-risk target for the prompt, and ensure direction labels/probabilities use the same task definitions as evaluation.
4. **Create a stratified S1 pilot across all ten instruments.** Select observations across tickers and outcome classes using validation data only; save the selection procedure and random seed (if randomized). Do not treat this pilot as final evaluation.
5. **Develop and freeze the S1 prompt using validation data.** Record a versioned prompt and model identifier, add an explicit point-in-time decision date/cut-off where appropriate, and do not tune on test outcomes.
6. **Run the full validation experiment.** Process the entire validation set with a robust resume strategy, record per-row features, probabilities, reasoning, failures, latency, and cost, then compute classification and probability metrics. Assess calibration only on validation data.
7. **Develop S2 with historical dated news.** Build a sourced, timestamped news dataset and point-in-time retrieval rules before evaluating event-aware claims. Define a fair S1/S2 same-observation comparison.
8. **Develop S3 with controlled inputs.** Give the multi-agent system the same quantitative/news information and decision-time boundary as S1/S2. Log each agent’s evidence and failures, then compare on identical observations.
9. **Conduct S4 ablations.** Remove one agent or input at a time under a frozen protocol and report differences without attributing causality beyond the design.
10. **Evaluate the held-out 2025 test period only after decisions are frozen.** Freeze labels, data, prompts, models, thresholds, metrics, and selection rules before running any final comparisons. Report uncertainty and limitations; do not claim superiority from the current pilot.

## 16. Reproducibility and File Reference

### Important scripts

| Path | Responsibility |
|---|---|
| `analytics/download_historical.py` | Downloads the ten requested yfinance histories. |
| `analytics/data.py` | Historical download/save helper and live cached-price retrieval. |
| `analytics/validate_historical.py` | Prints raw OHLCV/date-quality checks. |
| `analytics/prepare_dataset.py` | Builds the common-date close panel from files in the historical directory. |
| `analytics/calculate_returns.py` | Writes daily simple returns. |
| `analytics/historical_volatility.py`, `analytics/generate_volatility_dataset.py` | Implements and applies rolling historical volatility. |
| `analytics/generate_forward_outcomes.py` | Writes five-session forward returns and direction labels. |
| `analytics/generate_risk_labels.py` | Writes future realized volatility, high-risk labels, and training thresholds. |
| `analytics/build_research_dataset.py` | Joins features and outcomes into the master dataset. |
| `analytics/create_splits.py` | Creates chronological train, validation, and test files. |
| `analytics/validate_s0_data.py` | Prints required-column, missingness, duplicate, and date checks for split files. |
| `analytics/run_s0_baseline.py` | Calculates S0 predictions and prints S0 metrics. |
| `server/ai.js` | Defines the live explanation and structured S1 Gemini calls. |
| `server/benchmark/runS1.js` | Runs up to 20 validation observations and appends pilot output. |
| `server/benchmark/testS1.js` | Sends one fixed-feature Gemini smoke-test request; it is not an automated test suite. |
| `server/benchmark/results/s1_validation_predictions.csv` | Stored 20-row S1 pilot. |

### Commands implied by the script paths

Run the historical scripts from `analytics/`, because their imports and data paths are relative to that directory. In a Windows shell, the intended sequence is:

```text
cd analytics
py download_historical.py
py validate_historical.py
py prepare_dataset.py
py calculate_returns.py
py generate_volatility_dataset.py
py generate_forward_outcomes.py
py generate_risk_labels.py
py build_research_dataset.py
py create_splits.py
py validate_s0_data.py
py run_s0_baseline.py
```

This is the dependency order implied by the source; it has not been run as part of this documentation audit. Important caveats: `validate_historical.py` currently globs every `*.csv` in the directory, including derived datasets without the required OHLCV columns, so it is not safely rerunnable against the populated directory as written. `analytics/requirements.txt` does not list `scikit-learn`, which `run_s0_baseline.py` imports. The project notes recommend Python 3.12 and `.venv312`, but package installation and full reproduction were not verified here.

The S1 runner is invoked from `server/` by `node benchmark/runS1.js`; the one-call smoke test is `node benchmark/testS1.js`. Both require the Gemini credential in `server/.env` and may incur API usage; no secret is included in this document. The S1 runner requires `csv-parse/sync`, but `csv-parse` is absent from the checked-in `server/package.json` and `server/package-lock.json`, so a clean install is not sufficient to reproduce it until the dependency is declared. The runner also reads the analytics CSVs at the relative path described in Section 10 and writes the pilot CSV, so it is an experiment command, not a read-only check.

### Required dependencies and outputs

- Python service/research dependencies are listed in `analytics/requirements.txt`; the S0 script additionally imports `scikit-learn`, which is missing from that file.
- Node server dependencies are listed in `server/package.json`; S1 additionally imports `csv-parse/sync`, which is missing from the manifest and lockfile. Gemini access requires a valid server-side environment configuration, whose values are intentionally not recorded here.
- The historical pipeline consumes the ten raw CSV files and generates the intermediate files in `analytics/data/historical/`, then the master and split CSVs. S0 writes `s0_predictions.csv`. S1 reads `train_dataset.csv`, `validation_dataset.csv`, and `combined_close_prices.csv`, and writes `server/benchmark/results/s1_validation_predictions.csv`.

## Audit Notes and Items Needing Verification

- The current raw OHLCV files were checked for the validation conditions described in Section 5; the repository does not contain a saved validation log or data checksum.
- The project notes disagree with current high-risk label counts; the source thresholds and current CSV should be reconciled before publication.
- S0 metric values are recorded in `PROGRESS.md` and were independently recomputed from the prediction rows during this audit; no standalone metrics result file is present.
- The S1 pilot has only 20 successful records. Its reported model/prompt provenance, selection rationale, and run timestamps are absent.
- `csv-parse` and `scikit-learn` are missing from the dependency manifests needed for clean S1/S0 reproduction.
- The specific proposed RQs are not verbatim in `PROJECT_CONTEXT.md`; they require confirmation as the study’s final protocol.
- No external scholarly citations, power analysis, confidence intervals, or statistical tests are in the repository. No claims of statistical significance, predictive superiority, calibration, or causal improvement are made in this document.
