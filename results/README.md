# Reproducing everything in `results/`

All files here are produced by scripts; none are hand-written. Run from the repo root. `PY` = `.venv312/Scripts/python.exe`
(or any Python with `analytics/requirements.txt` installed). Node scripts read `server/.env` for `GEMINI_API_KEY`.
Prerequisite: raw prices in `analytics/data/historical/` (`PY analytics/download_historical.py`, needs internet).

| Step | Command | Output |
|---|---|---|
| 1. Decision-time inputs (no outcomes) | `PY evaluation/make_cases.py` | `cases/{dev,val,test}.jsonl`, `thresholds.json` (hv20 thresholds, dev only) |
| 2. Dev labels + high-risk threshold (dev only) | `PY evaluation/make_labels.py --split dev` | `labels_dev.csv`, `label_thresholds.json` |
| 3. Rule baselines | `PY evaluation/s0.py --split dev` / `val` | `runs/<split>/S0.jsonl`, `S0m.jsonl` |
| 4. Validation labels | `PY evaluation/make_labels.py --split val` | `labels_val.csv` |
| 5. LLM systems on validation | `node evaluation/run_systems.js --split val --systems S1,S3q,S4-B,S4-C --sample 40` | `runs/val/*.jsonl`, `evidence/val/*.jsonl`, `subsamples/val_40.json`, `llm_cache/` |
| 6. Score validation | `PY evaluation/score.py --split val --systems S0 S0m S1 S3q S4-B S4-C` | `scores_val.json` |
| 7. Calibration (val) | `PY evaluation/calibration.py --splits val` | `calibration.json`, `calibration_reliability.png` |
| 8. **Freeze** (after dev/val work, before test) | `PY evaluation/freeze.py create`, then `git add results/FROZEN.json && git commit` | `FROZEN.json` (sha256 of config, prompts, rules, thresholds, case files) |
| 9. Test run | `PY evaluation/s0.py --split test`; `node evaluation/run_systems.js --split test --systems S1,S3q,S4-B,S4-C --sample 120` | `runs/test/*.jsonl` |
| 10. Test labels (after predictions) | `PY evaluation/make_labels.py --split test` | `labels_test.csv` |
| 11. Score + calibration on test | `PY evaluation/score.py --split test --systems S0 S0m S1 S3q S4-B S4-C`; `PY evaluation/calibration.py --splits val test` | `scores_test.json`, `calibration.json` |
| 12. Non-determinism | `node evaluation/run_systems.js --split test --systems S1,S3q --sample 120 --limit 30 --repeats 3` | extra `repeat>0` records, reported by `score.py` |
| 13. Evidence evaluation | `node evaluation/evidence.js judge --split test --systems S1,S3q --sample 30`; `node evaluation/evidence.js export`; (optionally fill `human_label` in `evidence_annotation.csv`); `PY evaluation/evidence_metrics.py` | `evidence_judgments.jsonl`, `evidence_annotation.csv`, `evidence_metrics.json` |
| 14. Tables | `PY evaluation/make_tables.py --split test`; `PY evaluation/reference_check.py` | `table_10_1_main.md`, `table_10_2_ablation.md`, `black_scholes_reference.md/json` |
| Forward test (daily) | `node evaluation/forward_logger.js`; five sessions later `node evaluation/forward_score.js`; `PY evaluation/score.py --split forward --systems S0 S1 S2 S3 S4-A` | `forward/<date>/<ticker>.json`, `runs/forward/*`, `scores_forward.json` |

## Guards
* `make_labels.py --split test`, `s0.py --split test`, `calibration.py --splits ... test` and
  `run_systems.js --split test` **refuse to start** unless `results/FROZEN.json` exists and every hash still matches
  (tests: `evaluation/tests/test_protocol.py`, `evaluation/test/runner.test.js`).
* `score.py` warns if any test run record was created after the test labels were computed.
* Resume: `run_systems.js` skips finished (case, system, repeat) keys, retries errored ones, and caches LLM responses.

## Interpreting results
Every score is labelled **preliminary**. No result here supports a claim of predictive skill, profitability or
superiority of any system; see `docs/LIMITATIONS.md`. `llm_cache/` and `cases/` are git-ignored (large, regenerable).
