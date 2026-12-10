# Final results tables (Report Tables 10.1 and 10.2 format)

Generated from `results/scores_test.json` by `evaluation/make_tables.py` (copied verbatim from `results/table_10_1_main.md`
and `results/table_10_2_ablation.md`); nothing is typed by hand. Test split = calendar 2025, frozen protocol
(`results/FROZEN.json` verified before scoring). **Everything is PRELIMINARY: no significance or predictive-skill claim.**

**n by system (test split, repeat 0):** S0 432, S0m 432, S1 120, S3q 120, S4-B 120, S4-C 120. S2, S3 and S4-A are not
scored (forward test only; predictions logged 2026-12-07). LLM systems are scored on a fixed 120-case stratified
subsample; the matched-subsample S0 row is the like-for-like reference. S4-B and S4-C were completed on 2026-12-07
(see `docs/PROTOCOL_AMENDMENT.md`).

**Contamination note:** the older S0 momentum rule (`PROGRESS.md`, accuracy 31.30 %) was run on the whole 2025 test split
once before this protocol was frozen. It has no parameters fitted on test, but the test year was not untouched. LLMs may
also have seen 2022-2025 market data in pretraining.

## Table 10.1 - Main comparison

**Table 10.1 - Main comparison, test split (PRELIMINARY).** Brier/log loss only for systems that emit probabilities. LLM systems are scored on a fixed stratified subsample; the matched-subsample S0 row is the like-for-like reference.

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

**Table 10.2 - Ablation (S3q is the reference; test split, PRELIMINARY).**

| System | n valid/cases | Accuracy | Macro-F1 | Risk P/R/F1 | Vol MAE | Brier (dir) | Log loss (dir) | ECE (risk) | Latency p50/p95 ms | Fail/invalid |
|---|---|---|---|---|---|---|---|---|---|---|
| S3q | 120/120 | 0.342 | 0.330 | 0.176/0.143/0.158 | 0.0866 | 0.709 | 1.156 | 0.155 | 1295/1594 | 0.000/0.000 |
| S4-B | 120/120 | 0.308 | 0.294 | 0.176/0.143/0.158 | 0.0886 | 0.729 | 1.181 | 0.165 | 1432/2217 | 0.000/0.000 |
| S4-C | 120/120 | 0.342 | 0.331 | 0.176/0.143/0.158 | 0.0877 | 0.718 | 1.168 | 0.156 | 1752/7212 | 0.000/0.000 |

Paired differences (accuracy, macro-F1) with seeded bootstrap 95% intervals:

| Comparison | Matched cases | dAccuracy [CI] | dMacro-F1 [CI] | Label |
|---|---|---|---|---|
| S0->S1 | 120 | +0.083 [+0.025, +0.142] | +0.065 [+0.013, +0.117] | preliminary |
| S0->S3q | 120 | +0.050 [+0.000, +0.100] | +0.040 [-0.003, +0.086] | preliminary |
| S1->S3q | 120 | -0.033 [-0.100, +0.033] | -0.024 [-0.087, +0.036] | preliminary |
| S3q->S4-B | 120 | -0.033 [-0.092, +0.025] | -0.036 [-0.093, +0.015] | preliminary |
| S3q->S4-C | 120 | +0.000 [-0.058, +0.058] | +0.001 [-0.050, +0.052] | preliminary |

S2: not run - forward test only (no point-in-time historical news).

S3: not run - forward test only (needs fundamentals and news).

S4-A: not run - forward test only (needs news to ablate).

## Partial or not available
* Evidence support: automated judge on 15 of 40 validation cases only; no human labels.
* Repeated runs: 30 test cases; direction disagreement S1 6.7 %, S3q 20 %; risk flag 0 %.
* Cost per assessment: not recorded.
* Calibrated probabilities: withheld; the calibrated alignment score did not beat the base rate on validation or test
  (`results/calibration.json`).
* S2, S3, S4-A: not scored.
