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
