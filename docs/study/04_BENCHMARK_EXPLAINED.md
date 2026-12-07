# 04 The benchmark, explained

Who this is for: a student who must explain the QuantLens test ("benchmark") and defend its numbers honestly.
Sources read: `evaluation/config.json`, `results/FROZEN.json`, `results/scores_{dev,val,test}.json`,
`results/table_10_1_main.md`, `results/table_10_2_ablation.md`, `results/calibration.json`, `results/labels_*.csv`,
`results/subsamples/*.json`, `results/README.md`, and the code in `evaluation/` (`labels.py`, `s0.py`, `systems.js`,
`metrics.py`, `score.py`, `calibration.py`, `frozen.py`, `freeze.py`). Numbers marked **(derived)** are my arithmetic on
those files; I say how. Everything is labelled **preliminary** by the project itself.

## 0. The honest headline

- Chance for three classes (Bearish / Neutral / Bullish) is about 33%.
- Just guessing the most common class ("always Neutral" on the test set) would score 37.3% on all 432 test cases and 48.3% on the 120-case LLM subsample (derived from `results/labels_test.csv` and `results/subsamples/test_120.json`).
- Every system's accuracy is in the range 22% to 38%. On the 120-case subsample the LLM systems (S1 37.5%, S3q 34.2%) are **below** the 48.3% always-Neutral guess.
- So the results do **not** show that any system predicts direction. The project says so itself ("No claim of statistical significance or predictive skill is made", `table_10_1_main.md`). Use that sentence.

## 1. The question the benchmark asks

"For a stock on a given date, can the system say if it will go Bullish, Bearish or Neutral over the next 5 trading sessions, and whether the next week will be unusually volatile ('high risk')?" It does **not** test profit, trading, or option prices.

## 2. Universe, dates and how a case is built (`evaluation/config.json`)

- **Universe:** 9 NSE stocks: RELIANCE, TCS, INFY, HDFCBANK, ICICIBANK, SBIN, ITC, LT, BHARTIARTL (all `.NS`). Benchmark index `^NSEI` (used as market context, not as a case).
  The config says they were "fixed by the project before this protocol was written" and that **no liquidity ranking was run**; `results/universe_liquidity.csv` lists average traded value per stock descriptively. It is not a random or complete sample.
- **Decision dates:** one decision every 5 benchmark sessions; the decision time is the NSE close, 15:30 IST (10:00 UTC).
- **Horizon:** 5 sessions ahead.
- **Case:** (stock, decision date). The system sees only data up to that date (`as_of` truncation, file 03).
- **Option inputs used inside cases:** strike = nearest rupee to the spot price, 30 days, rate 0.065, dividend yield 0 (`config.json`).
- **Data:** daily CSVs from `analytics/data/historical/`, downloaded with yfinance (adjusted prices).

Case counts (rows of `results/labels_*.csv`, derived): dev 882, val 432, test 432.

## 3. The label: what counts as the "right answer" (`evaluation/labels.py`)

- **Forward return** = (close 5 sessions after the decision / close on the decision date) - 1 (a simple return).
- **Direction label:** Bullish if the forward return is above +1%; Bearish if below -1%; otherwise Neutral. Example (toy): +1.8% -> Bullish; -0.4% -> Neutral.
- **High-risk label:** 1 if the realised volatility of those next 5 daily returns, annualised (sample std x sqrt(252)), is above that stock's 75th-percentile volatility measured on the **development period only** (`results/label_thresholds.json`). By construction about 25% of dev cases are high risk (see below).
- **S0's high-risk rule** (the system's guess) uses the stock's 20-session historical volatility `hv20` against its dev 75th percentile (`results/thresholds.json`).

Label counts (derived by counting `results/labels_*.csv` and `results/subsamples/*.json`):

| Set | n | Bearish | Neutral | Bullish | Always-majority accuracy | High-risk cases |
|---|---|---|---|---|---|---|
| Dev (2022-2023) | 882 | 280 | 242 | 360 | 0.408 (Bullish) | 225 |
| Val (2024) | 432 | 138 | 116 | 178 | 0.412 (Bullish) | 110 |
| Test (2025) | 432 | 121 | 161 | 150 | 0.373 (Neutral) | 70 |
| Test LLM subsample (120) | 120 | 27 | 58 | 35 | **0.483 (Neutral)** | 21 |
| Val subsample (40) | 40 | 13 | 11 | 16 | 0.400 (Bullish) | 12 |

Plain reading: the most common class changes from split to split, so a fixed "majority" rule would not carry over. The 120-case subsample has far more Neutral cases than the full test set, which makes its majority baseline high.

## 4. Splits, the purge gap and leakage

- **Dev** 2022-01-01 to 2023-12-31 (used to build and tune: thresholds, calibration). **Val** 2024 (used to check). **Test** 2025 (touched once, after freezing).
- **Purge gap:** the first 5 sessions of val and test are skipped, and a case is kept only if its 5-session label window ends inside its own split. This stops a label that looks into the next split.
- **Leakage** = information from the future (or from the test answers) leaking into a prediction. How it is guarded:
  1. `as_of` truncation: indicators and prompts use only rows dated on or before the decision date (`analytics/data.py`).
  2. Test labels are computed **after** predictions (`labels_test.meta.json`: `computedAt` 2026-12-06T04:46:57Z). `score.py` warns if any run record was created after the labels. It did: see section 9.
  3. Thresholds (hv20, high-risk) come from dev only.
  4. Base rates used for Brier comparisons come from dev only.
  5. The LLM prompt hides identities: tickers and dates are anonymised (`classify-v1.0`), temperature 0.
  6. The freeze guard (next section).
- **Leakage that is NOT removed** (stated in `docs/HANDOFF.md:175` and `docs/RESULTS_TABLES.md:11`, which I read via search): the LLM may already have seen 2022-2025 market data in its training; yfinance prices are adjusted at download time; and an older momentum rule had been run on the full 2025 test split before this protocol existed (S0m note, section 6).

## 5. What `FROZEN.json` proves, and what it does not

`results/FROZEN.json` records: protocol version 1.0, `frozenAt` 2026-12-06T04:18:16Z, git commit `b5b84ebde0190f1828727a3a28c23793525e25c0`, the split dates and purge rule, and a SHA-256 fingerprint (a hash: a code that changes if the file changes by one character) of the config, the scoring rules, the prompts, the conflict and fidelity code, the thresholds and the case files.

- **Proves:** at the time of freezing these files were fingerprinted; the test split refuses to run unless every fingerprint still matches (`frozen.py`, tests in `evaluation/tests/test_protocol.py`). The test labels were created after the freeze (04:46:57Z is after 04:18:16Z).
- **Does not prove:** that nobody tuned on the test set before the freeze (the contamination note says an older rule had seen the 2025 data); that the LLM never saw 2025 data; that the live app equals the frozen code.
- **Today it no longer verifies.** I ran `freeze.py verify` this session and it fails because two frozen files changed after the freeze: `analytics/confidence.py` and `server/orchestrator/synthesizer.js`. From reading the diffs: `confidence.py` gained missing-indicator warnings and a refactor (`classify_outlook` -> `_classify` plus warnings) with no change to label or score logic; `synthesizer.js` changed error handling (safe messages, debug records, a deadline break, `fallbackReason`). These look like non-scoring changes but I did not re-run the benchmark to prove the results are unchanged. State it as "the freeze was valid at test time; later edits are listed here". The hash for `synthesizer.js` in the freeze is `68dad024...`.

## 6. The systems (what goes in, what comes out)

| Id | Inputs | Output | Uses LLM? | Where it can run |
|---|---|---|---|---|
| **S0** | the three-vote Confidence Outlook (file 02): label mapped to direction; high-risk if `hv20` above the dev 75th percentile | direction + high-risk flag; no probabilities | no | historical |
| **S0m** | a momentum rule: 5-session return above +1% -> Bullish, below -1% -> Bearish, else Neutral (`roc5`) | direction (same risk rule as S0) | no | historical |
| **S1** | one Gemini call on the full numeric bundle (indicators, options, volatility, market context), prompt `classify-v1.0`, anonymised | direction, direction probabilities, high-risk probability, 5-day volatility estimate, reasoning | yes | historical |
| **S2** | S1 + dated news | same | yes | **forward only** (no point-in-time historical news) |
| **S3q** | the quantitative agents only: technical, options, riskScenario, marketRisk + conflicts, then the classification call | same + claim ids | yes | historical |
| **S3** | full six agents (adds fundamentals + news) | same | yes | **forward only** (fundamentals/news not point-in-time) |
| **S4-A** | S3 without news | same | yes | forward only |
| **S4-B** | S3q without the marketRisk agent | same | yes | historical |
| **S4-C** | S3q without the conflict checker | same | yes | historical |

The LLM-based high-risk flag is "probability at least 0.5" (`evaluation/systems.js`).
LLM settings: temperature 0; up to 3 repeats configured for a non-determinism check; Gemini model recorded in the runs was `gemini-3.5-flash-lite` while the code default is `gemini-3.1-flash-lite` (see `DOC_CONFLICTS.md`).

**The 120-case subsample:** because LLM calls cost time and quota, the LLM systems run on a fixed subsample of the test split: 120 cases, stratified by ticker, seed 20260101 (`config.json`, `results/subsamples/test_120.json`). Validation used 40 cases. A "matched S0" row scores S0 on exactly the same cases so the comparison is fair. The sample is small (see bootstrap).

## 7. The metrics, in plain English (`evaluation/metrics.py`)

- **Accuracy:** share of cases where the predicted direction equals the label. Example: 45 right out of 120 = 0.375.
- **Precision (P)** for a class: of the times the system said "Bullish", how often was it right. **Recall (R):** of the real Bullish cases, how many it found. **F1:** a balance of the two: `2PR/(P+R)`.
- **Macro-F1:** the average of the three classes' F1 (each class counts equally), so a system cannot win by always saying the big class.
- **Confusion matrix:** a grid; rows = true class, columns = predicted class; the diagonal is correct.
- **Risk P/R/F1:** the same three numbers for the yes/no "high risk" flag.
- **Volatility MAE:** mean absolute error of the predicted 5-day volatility versus the real one (smaller is better). Example (toy): predicting 0.25 when the truth was 0.20 is an error of 0.05.
- **Brier score** (probabilities): the average squared gap between the predicted probabilities and what happened. For direction QuantLens sums over the three classes (range 0 to 2). Example (toy): the system gives Bullish 0.5, Neutral 0.3, Bearish 0.2 and the truth is Bullish: (0.5-1)^2 + 0.3^2 + 0.2^2 = 0.25 + 0.09 + 0.04 = 0.38. Lower is better. Guessing 1/3 each gives 0.667 (derived).
- **Base-rate Brier:** the Brier score you get by always predicting the dev-period class frequencies. A useful system must beat it.
- **Log loss:** like Brier but punishes confident wrong answers harder: `-ln(probability given to the true class)`, averaged. Example (toy): true class given 0.5 -> 0.69.
- **ECE (expected calibration error):** group predictions into 10 equal probability bins (0 to 0.1, 0.1 to 0.2, ...), compare the average predicted probability with the actual hit rate in each bin, average the gaps weighted by bin size. 0 = perfectly calibrated.
- **Latency p50 / p95:** median and 95th-percentile response time in ms.
- **Fidelity error rate:** share of AI texts that contained a number not in the input (file 03).
- **Invalid claim-id rate:** share of AI statements citing an id that does not exist.

## 8. The bootstrap, step by step (`config.json` bootstrap; `evaluation/metrics.py`)

Purpose: say how much a difference might be luck. For two systems A and B on the same N cases:
1. Compute the real difference `metric(B) - metric(A)`.
2. Draw N cases **with replacement** (some repeated, some left out) to make a pretend test set.
3. Recompute `metric(B) - metric(A)` on it.
4. Repeat **2000** times (seed 7, so it is repeatable).
5. Sort the 2000 differences and take the 2.5th and 97.5th percentiles: the **95% interval**.
6. If the interval excludes 0, the difference is "unlikely to be zero under this resampling"; if it includes 0, it is not clearly different.
Marked "preliminary" while N < 200. Caveat in code/notes: cases are resampled independently, but cases overlap in time and across stocks, so the interval is **too optimistic** (too narrow).

## 9. Results (copied from the result files)

All values from `results/scores_*.json`, `table_10_1_main.md`, `table_10_2_ablation.md`.

### Test split (2025), preliminary: Table 10.1

| System | n | Accuracy | Macro-F1 | Risk P/R/F1 | Vol MAE | Brier (dir) | Log loss (dir) | ECE risk | Latency p50/p95 ms |
|---|---|---|---|---|---|---|---|---|---|
| S0 | 432 | 0.299 | 0.294 | 0.265/0.257/0.261 | 0.0774 | n/a | n/a | n/a | 0/0 |
| S0m | 432 | 0.315 | 0.311 | 0.265/0.257/0.261 | 0.0774 | n/a | n/a | n/a | 0/0 |
| S1 | 120 | 0.375 | 0.355 | 0.176/0.143/0.158 | 0.0856 | 0.712 | 1.162 | 0.163 | 1226/1484 |
| S3q | 120 | 0.342 | 0.330 | 0.176/0.143/0.158 | 0.0866 | 0.709 | 1.156 | 0.155 | 1295/1594 |
| S0 (matched 120) | 120 | 0.292 | 0.290 | 0.176/0.143/0.158 | 0.0838 | n/a | n/a | n/a | 0/0 |
| S2, S3, S4-A | not run: forward test only | | | | | | | | |

Reading it: all systems are within a few points of 33%; S1 is highest at 0.375 but that is below the 0.483 always-Neutral guess **on the same 120 cases** (derived, section 3). On the full test set the rule systems S0 (0.299) and S0m (0.315) are both below the 0.373 always-Neutral baseline (derived), and S0 is also below 0.333.
Probabilities: the LLM Brier scores (S1 0.7116, S3q 0.7092) are **worse** than the dev base-rate predictor's 0.6965 (`brier_direction_base_rate`). High-risk Brier 0.1861 (S1) and 0.1846 (S3q) are worse than the base rate 0.1508. So the stated probabilities are not useful, which is why the app shows none.
Odd detail: the risk precision/recall/F1 for S1, S3q and matched-S0 are identical (0.176/0.143/0.158, i.e. 3 hits of 17 flags, of 21 true high-risk cases, derived from precision and recall). I did not investigate why; one plausible reason is the LLM follows the volatility figure in its input. Unverified.

### Ablation: Table 10.2 and paired differences (test, preliminary)

| System | n | Accuracy | Macro-F1 | Risk P/R/F1 | Brier (dir) | Base-rate Brier |
|---|---|---|---|---|---|---|
| S3q | 120 | 0.342 | 0.330 | 0.176/0.143/0.158 | 0.709 | 0.6965 |
| S4-B | **75** | 0.307 | 0.284 | 0.222/0.154/0.182 | 0.751 | 0.7079 |
| S4-C | not run on test | | | | | |

| Comparison | n | Change in accuracy [95% interval] | Change in macro-F1 [95% interval] |
|---|---|---|---|
| S0 -> S1 | 120 | +0.083 [+0.025, +0.142] | +0.065 [+0.013, +0.117] |
| S0 -> S3q | 120 | +0.050 [0.000, +0.100] | +0.040 [-0.003, +0.086] |
| S1 -> S3q | 120 | -0.033 [-0.100, +0.033] | -0.024 [-0.087, +0.036] |
| S3q -> S4-B | 75 | -0.053 [-0.133, +0.013] | -0.058 [-0.128, +0.007] |

Reading: S1 beat the matched S0 by 8.3 points and the interval excludes 0, but S0 itself is below chance on those cases, and the interval is optimistic. S3q (the agents) did not beat S1 (the single call): the difference is -3.3 points and the interval includes 0. Removing marketRisk (S4-B) changed accuracy by -5.3 points with an interval including 0, on 75 cases only.

### Validation split (2024), preliminary

| System | n | Accuracy | Macro-F1 | Brier (dir) | Base-rate Brier |
|---|---|---|---|---|---|
| S0 | 432 | 0.3241 | 0.3105 | n/a | |
| S0m | 432 | 0.3218 | 0.3182 | n/a | |
| S1 | 40 | 0.225 | 0.2106 | 0.7445 | 0.6589 |
| S3q | 40 | 0.300 | 0.2723 | 0.7209 | 0.6589 |
| S4-B | 40 | 0.300 | 0.2772 | 0.7526 | 0.6589 |
| S4-C | 40 | 0.300 | 0.2760 | 0.7578 | 0.6589 |
| S0 (matched 40) | 40 | 0.275 | 0.250 | n/a | |

Paired accuracy differences on validation (`paired` block of `scores_val.json`, checked): S0 -> S1 -0.05 [-0.15, +0.05]; S0 -> S3q +0.025 [0.0, +0.075]; S1 -> S3q +0.075 [-0.025, +0.175]; S3q -> S4-B 0.0 [-0.10, +0.10]; S3q -> S4-C 0.0 [-0.075, +0.075].
**S1's gain over S0 reverses on validation** (+8.3 on test, -5.0 on validation). With 40 and 120 cases and wide intervals, this is better read as "no stable difference" than as a win or a loss. The Methodology page shows this reversal note (`validationNote` in `evidenceModel.js`).

### Development split (2022-2023): rule systems only

S0: n 882, accuracy 0.3560, macro-F1 0.3316, risk precision = recall = F1 = 0.387 (support 225 high-risk cases; `scores_dev.json`). S0m: accuracy 0.3288, macro-F1 0.3173. Vol MAE 0.0787. Dev majority baseline 0.408 (Bullish): both are below it.

### Confusion matrices, test (rows = true Bearish / Neutral / Bullish; columns = predicted in the same order)

| System | Matrix | Predicted counts (B/N/Bu) |
|---|---|---|
| S0 (n 432) | [[37,33,51],[54,34,73],[59,33,58]] | 150 / 100 / 182 |
| S1 (n 120) | [[8,10,9],[16,25,17],[13,10,12]] | 37 / 45 / 38 |
| S3q (n 120) | [[9,9,9],[18,21,19],[15,9,11]] | 42 / 39 / 39 |
| S4-B (n 75) | [[5,7,7],[14,14,10],[8,6,4]] | 27 / 27 / 21 |

Per-class precision / recall / F1 from these matrices (derived by me; the S1 F1s 0.25 / 0.485 / 0.329 match `scores_test.json`):

| System | Bearish P/R/F1 | Neutral P/R/F1 | Bullish P/R/F1 |
|---|---|---|---|
| S0 | 0.247/0.306/0.273 | 0.340/0.211/0.261 | 0.319/0.387/0.349 |
| S1 | 0.216/0.296/0.250 | 0.556/0.431/0.485 | 0.316/0.343/0.329 |
| S3q | 0.214/0.333/0.261 | 0.538/0.362/0.433 | 0.282/0.314/0.297 |
| S4-B | 0.185/0.263/0.217 | 0.519/0.368/0.431 | 0.190/0.222/0.205 |

Reading: Bearish and Bullish are hard for every system (P near or below 0.32). The LLMs do best on Neutral (F1 0.43 to 0.49) because Neutral is the commonest class in the subsample. S0 over-predicts Bullish (182 of 432).

## 10. The calibration check and why probabilities are withheld (`evaluation/calibration.py`, `results/calibration.json`)

Question: can the 0 to 100 Confidence Outlook score be turned into a real probability?
Method: a "hit" = S0 said Bullish or Bearish and the real direction matched. Group dev cases by score (only the scores 67 and 100 occur) and estimate the hit rate per score with Laplace smoothing `(hits + 1) / (n + 2)` (adding one imaginary hit and miss so small groups are not extreme).
- Dev (n 701): score 67: n 222, hit rate 0.4107; score 100: n 479, hit rate 0.3638; overall base rate 0.3780.
- Val (n 332): calibrated Brier 0.22469 vs base-rate 0.22373 (not beaten), ECE 0.0483.
- Test (n 332): calibrated Brier 0.21412 vs base-rate 0.21271 (not beaten), ECE 0.0939, observed hit rate 0.286.
Rule: show a probability only if the calibrated Brier beats the base-rate predictor on every held-out split. It did not, so `exposeCalibratedProbability` is `false`, with the reason "Withheld: calibrated Brier did not beat the dev base-rate predictor on every held-out split." Also note the score 100 hit rate (0.364) is **lower** than the score-67 rate (0.411): a higher score did not mean a higher chance, which supports "not a probability".

## 11. Honest caveats (list to reuse)

1. **Near chance.** Accuracies 0.22 to 0.38 vs 0.333 chance. The 120-case LLM subsample has an always-Neutral baseline of 0.483, above every system.
2. **Single year, 9 stocks, overlapping cases.** One test year (2025), one market; cases for the same stock 5 sessions apart overlap in market conditions. Bootstrap intervals are optimistic.
3. **S0m contamination.** An older momentum rule had been run on the entire 2025 test split before the protocol (docs/HANDOFF.md:175, docs/RESULTS_TABLES.md:11). Its accuracy in `docs/PROGRESS.md` is quoted as 31.30%; the file `scores_test.json` gives S0m 0.3148 (a different, later run; see `DOC_CONFLICTS.md`). Also S0m's test numbers are scored on the whole test split, not the subsample.
4. **LLM may have seen the period** (training data cutoff overlaps 2022-2025); anonymising tickers and dates reduces but does not remove this.
5. **S1's gain reverses on validation** (+0.083 test, -0.050 validation).
6. **S3q is not better than S1** (-0.033 [-0.100, +0.033]). The agents add structure, evidence ids and checks, not measured accuracy.
7. **S4-B has n = 75**, not 120: the run is partial. **S4-C was not run on test** (validation only).
8. **Probabilities are worse than the base rate** (Brier S1 0.7116, S3q 0.7092 vs 0.6965) and the outlook score fails calibration.
9. **Repeats/non-determinism:** `scores_test.json` has a stale non-determinism block (1 case). The working-copy run files (uncommitted) contain 30 extra cases at repeats 1 and 2. From those files I counted direction disagreement in 2 of 30 cases for S1 and 6 of 30 for S3q, and no risk-flag disagreement; these are **not** in any scored file.
10. **Timing warning in the scorer:** `scores_test.json` notes say "S1: 1 record(s) outside the frozen subsample test_120.json excluded from scoring" and "WARNING: some run records were created after the test labels were computed" (1 record). I found 1 stray S1 record with model "mock" (RELIANCE.NS on 2025-01-08, outside the subsample) in the uncommitted file. It was excluded from scoring.
11. **Freeze no longer verifies** (section 5).

## 12. What was not run (and why)

| Item | Status | Reason (from `table_10_1_main.md`, `README.md`, `evidenceModel.js`) |
|---|---|---|
| S2, S3, S4-A | not run | forward test only: needs point-in-time news and fundamentals, which are not available for the past; a daily logger exists (`evaluation/forward_logger.js`, `forward_score.js`) |
| S4-C on test | not run | validation only so far |
| S4-B on the remaining 45 cases | partial | run stopped at 75 of 120 |
| Evidence judge and human annotation (evidence-support, unsupported-claim rates) | not run | the Methodology page lists "Evidence judge" as not measured |
| Repeated-run variability in the scored file | not completed | see caveat 9 |
| Full 120-case results for S1 repeats | partial | 30 cases only |
| Any profit or trading simulation | not part of this project | not in the config |
| Real-time/forward results | none yet | forward test not scored |

## What I did not verify

- I did not re-run the benchmark, and did not recompute the bootstrap. Table and interval numbers are copied.
- The validation paired differences are the values I recorded earlier in this session from `scores_val.json`; I did not re-print that block when writing this file.
- The 31.30% figure quoted from `docs/PROGRESS.md` was not opened again here.
- I did not investigate why S1, S3q and matched-S0 risk scores are identical.
