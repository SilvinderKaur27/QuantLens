**Table 10.2 - Ablation (S3q is the reference; test split, PRELIMINARY).**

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

**Not completed (2026-12-06):** S4-B was stopped at 75 of 120 cases and S4-C was not run, and the 3-repeat non-determinism
run and the LLM evidence judge did not run, because the Gemini free-tier daily limit (500 requests/day) was exhausted
partway through. S4-B is compared only on its 75 matched cases. Resume with the commands in `results/README.md` once the
quota resets (the runner skips finished cases).
