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
