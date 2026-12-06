# Final results tables (Report Tables 10.1 and 10.2 format)

Generated from `results/scores_test.json` by `evaluation/make_tables.py` (copied verbatim from `results/table_10_1_main.md`
and `results/table_10_2_ablation.md`); nothing is typed by hand. Test split = calendar 2025, frozen protocol
(`results/FROZEN.json` verified before scoring). **Everything is PRELIMINARY: no significance or predictive-skill claim.**

**n by system (test split, repeat 0):** S0 432, S0m 432, S1 120, S3q 120, S4-B **75 (partial, run stopped when the Gemini
quota was exhausted)**, S4-C **not run on test** (validation only, n=40). S2, S3 and S4-A are not run (forward test only).
LLM systems are scored on a fixed 120-case stratified subsample; the matched-subsample S0 row is the like-for-like reference.

**Contamination note:** the older S0 momentum rule (`PROGRESS.md`, accuracy 31.30 %) was run on the whole 2025 test split
once before this protocol was frozen. It has no parameters fitted on test, but the test year was not untouched. LLMs may
also have seen 2022-2025 market data in pretraining.

## Table 10.1 - Main comparison

| System | n valid/cases | Accuracy | Macro-F1 | Risk P/R/F1 | Vol MAE | Brier (dir) | Log loss (dir) | ECE (risk) | Latency p50/p95 ms | Fail/invalid |
|---|---|---|---|---|---|---|---|---|---|---|
| S0 | 432/432 | 0.299 | 0.294 | 0.265/0.257/0.261 | 0.0774 | n/a | n/a | n/a | 0/0 | 0.000/0.000 |
| S0m | 432/432 | 0.315 | 0.311 | 0.265/0.257/0.261 | 0.0774 | n/a | n/a | n/a | 0/0 | 0.000/0.000 |
| S1 | 120/120 | 0.375 | 0.355 | 0.176/0.143/0.158 | 0.0856 | 0.712 | 1.162 | 0.163 | 1226/1484 | 0.000/0.000 |
| S3q | 120/120 | 0.342 | 0.330 | 0.176/0.143/0.158 | 0.0866 | 0.709 | 1.156 | 0.155 | 1295/1594 | 0.000/0.000 |
| S0 (matched subsample) | 120/120 | 0.292 | 0.290 | 0.176/0.143/0.158 | 0.0838 | n/a | n/a | n/a | 0/0 | 0.000/0.000 |
| S2 | not run: forward test only (no point-in-time historical news) | | | | | | | | | |
| S3 | not run: forward test only (needs fundamentals and news) | | | | | | | | | |
| S4-A | not run: forward test only (needs news to ablate) | | | | | | | | | |

No claim of statistical significance or predictive skill is made. Cases overlap in time and across tickers, and the test period is a single year.

## Table 10.2 - Ablation

| System | n valid/cases | Accuracy | Macro-F1 | Risk P/R/F1 | Vol MAE | Brier (dir) | Log loss (dir) | ECE (risk) | Latency p50/p95 ms | Fail/invalid |
|---|---|---|---|---|---|---|---|---|---|---|
| S3q | 120/120 | 0.342 | 0.330 | 0.176/0.143/0.158 | 0.0866 | 0.709 | 1.156 | 0.155 | 1295/1594 | 0.000/0.000 |
| S4-B | 75/75 | 0.307 | 0.284 | 0.222/0.154/0.182 | 0.0930 | 0.751 | 1.216 | 0.173 | 1325/1578 | 0.000/0.000 |
| S4-C | not run | | | | | | | | | |

Paired differences (accuracy, macro-F1) with seeded bootstrap 95% intervals:

| Comparison | Matched cases | dAccuracy [CI] | dMacro-F1 [CI] | Label |
|---|---|---|---|---|
| S0->S1 | 120 | +0.083 [+0.025, +0.142] | +0.065 [+0.013, +0.117] | preliminary |
| S0->S3q | 120 | +0.050 [+0.000, +0.100] | +0.040 [-0.003, +0.086] | preliminary |
| S1->S3q | 120 | -0.033 [-0.100, +0.033] | -0.024 [-0.087, +0.036] | preliminary |
| S3q->S4-B | 75 | -0.053 [-0.133, +0.013] | -0.058 [-0.128, +0.007] | preliminary |

S2: not run - forward test only (no point-in-time historical news).

S3: not run - forward test only (needs fundamentals and news).

S4-A: not run - forward test only (needs news to ablate).

## Not available (not run, not estimated)
* Evidence support / coverage / unsupported-claim rate: the automated judge was not run (Gemini quota); no human labels.
* Repeated-run non-determinism: `--repeats` runs were not completed (one stray repeat record is excluded).
* Cost per assessment: not recorded (`estimated_cost` is null).
* Calibrated probabilities: withheld; the calibrated alignment score did not beat the base rate on validation or test
  (`results/calibration.json`).
* S4-C on test; S4-B beyond 75 cases; S2, S3, S4-A.
