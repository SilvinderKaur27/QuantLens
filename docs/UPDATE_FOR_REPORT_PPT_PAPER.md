# QuantLens: results update for report, slides and paper (7 December 2026)

All results are **preliminary**. No claim of statistical significance or predictive skill.

## 1. What was run

| System | Description | Status now | Was before |
|---|---|---|---|
| S0, S0m | Rules, no LLM | Complete (432 test cases) | same |
| S1 | One LLM call on the numbers | Complete (120) | same |
| S3q | Number-based agents, then one LLM call | Complete (120) | same |
| S4-B | S3q without market risk agent | **Complete (120)** | 75 of 120 |
| S4-C | S3q without conflict checker | **Complete (120)** | validation only |
| S2 | S1 plus news | **Predictions logged, not scored** | not started |
| S3 | All agents | **Predictions logged, not scored** | not started |
| S3-nf (new) | S3 without fundamentals | **Predictions logged, not scored** | did not exist |
| S4-A | S3 without news | **Predictions logged, not scored** | not started |
| S4-B-fwd, S4-C-fwd | S3 without market risk / conflict checker | **Predictions logged, not scored** | not started |
| Evidence judge | Are explanation sentences supported? | **Partial (15 validation cases)** | not run |

LLM used for predictions: `gemini-3.5-flash-lite`.

## 2. Main results: test split (2025, 120 cases)

| System | Accuracy | Macro-F1 | Brier, direction (lower is better) | Volatility error (MAE) |
|---|---|---|---|---|
| S0 (same 120 cases) | 0.292 | 0.290 | n/a | 0.0838 |
| S1 | 0.375 | 0.355 | 0.712 | 0.0856 |
| S3q | 0.342 | 0.330 | 0.709 | 0.0866 |
| S4-B | 0.308 | 0.294 | 0.729 | 0.0886 |
| S4-C | 0.342 | 0.331 | 0.718 | 0.0877 |

S0 and S0m on all 432 cases: 0.299 and 0.315.

| Comparison | Accuracy difference | 95% interval |
|---|---|---|
| S1 to S3q | -0.033 | -0.100 to +0.033 |
| S3q to S4-B | -0.033 | -0.092 to +0.025 |
| S3q to S4-C | 0.000 | -0.058 to +0.058 |

* Always answering "Neutral" scores 0.483 on these 120 cases, above every system.
* Both LLM systems' probabilities are worse than using historical class frequencies.
* Validation (2024, 40 cases) accuracy: S1 0.225, S3q 0.300, S4-B 0.300, S4-C 0.300. The S1/S3q order reverses.
* Full tables: `results/table_10_1_main.md`, `results/table_10_2_ablation.md`.
* Do not compare latencies across run days: today's runs met a busy API service.

**Repeated runs (30 test cases):** the direction answer changed in 6.7 % of cases for S1 and 20 % for S3q. The
high-risk flag did not change for either.

## 3. Evidence support (new, partial)

15 of 40 validation cases (ICICI Bank, Infosys, L&T, Reliance), judged by `gemini-3.5-flash`.

| | S1 | S3q |
|---|---|---|
| Sentences supported / unsupported / ambiguous | 30 / 6 / 7 | 38 / 3 / 1 |
| Support rate, all sentences | 69.8% (30/43) | 90.5% (38/42) |
| Support rate, excluding comments on its own answer | 90.9% (30/33) | 95.0% (38/40) |
| Difference, all sentences (95% interval) | | +4.9 to +34.1 points |
| Difference, excluding those comments (95% interval) | | -7.7 to +16.4 points |

Report **both** rows. The second was chosen after seeing the results (a keyword filter for sentences about the
system's own probabilities or estimates). No human labels. The cases are those whose requests succeeded, not a random
sample. The agents receive ready-made sentences they can repeat, which makes support easier.

## 4. Reliance example
See `docs/RELIANCE_DEMO.md`. On 7 December every system answered Neutral. On 13 past test cases: S0 3, S1 4, S3q 5,
S4-B 3, S4-C 4 correct; always-Neutral 7. Too few to rank.

## 5. Text to use

**Conclusion (report and paper):**
> On historical data, the quantitative-agent pipeline showed no measurable gain in five-day direction accuracy over a
> single LLM call (34.2% against 37.5%; difference -3.3 points, 95% interval -10.0 to +3.3). Removing the market risk
> agent or the conflict checker made no clear difference. In a partial automated check of 15 validation cases, the
> agents' explanations had a higher support rate (90.5% against 69.8%), but most of the gap came from the single call
> commenting on its own probabilities. The full multi-agent system with news and fundamentals has not yet been scored.

**Limitations:**
> Results are preliminary: one test year, nine stocks, overlapping cases, and a model that may have seen the period in
> training. Evidence judging is partial, automated and without human annotation. The S4-B and S4-C runs were completed
> after the test labels had been computed; the systems were not given the labels.

**Future work:**
> Score the forward test, extend it over more dates, finish evidence judging with human labels, and record cost.

## 6. Slides

**What was evaluated**
* 120 test cases from 2025, 9 NSE stocks
* Single LLM call against number-based agents, plus two ablations
* Forward test started for the news and full-agent systems

**Findings**
* Accuracy: single call 37.5%, agents 34.2% (no clear difference)
* Neither beats always answering "Neutral" (48.3%)
* Explanations: agents better supported in a small check, mostly due to how the single call phrases its answer

**Takeaway**
* The extra agents have not yet earned their complexity on accuracy
* Their possible value is traceable explanations, still to be confirmed

## 7. Statements to remove or change
* "S4-B is partial (75 cases)" and "S4-C not run on test": both are complete.
* "No forward-test entries logged": 9 entries logged on 7 December 2026.
* "Evidence judge not run": now partial (section 3).
* Do **not** write "multi-agent is better" or "agents improve accuracy".

## 8. Changes to the method (mention in the report)
See `docs/PROTOCOL_AMENDMENT.md`: how S4 was completed under the original freeze, the new S3-nf system, the
forward logger changes and the batched evidence judge.

## 9. Finishing later
* **Forward test**, after the close on 14 December 2026, with the analytics service running:
  `node evaluation/forward_score.js`, then
  `python evaluation/score.py --split forward --systems S0 S1 S2 S3 S3-nf S4-A S4-B-fwd S4-C-fwd`.
  Nine cases from one date show that the pipeline works; they cannot rank the systems.
* **Evidence judging:** `GEMINI_MODEL=gemini-3.5-flash node evaluation/evidence_batch.js` (bash). It skips finished
  statements.
