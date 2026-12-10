# Protocol amendment 1 (7 December 2026)

Made before any forward-test entry was logged.

## Historical test split
`results/FROZEN.json` is unchanged. `analytics/confidence.py` and `server/orchestrator/synthesizer.js` were edited
after the freeze, so the remaining S4-B and S4-C test cases were run in a temporary copy of the project with both
files restored from commit `2f6c950`, where the freeze check passes.

## Forward test
* **New system S3-nf:** S3 without the fundamentals agent. S2 has news but no fundamentals, while S3 has both, so
  **S2 vs S3-nf** is the like-for-like comparison of single call and agents. Defined in `evaluation/forward_systems.js`.
* **Evidence is saved** to `results/evidence/forward/<system>.jsonl` so forward answers can be judged.
* **Incomplete entries are not saved** (a failed or invalid LLM answer, failed news fetch or incomplete news agent).
  The logger can be rerun the same evening.
* **Code version:** the forward test uses the current code, including the two files edited after the freeze.
* **Comparisons added** to `evaluation/score.py`: S1/S2, S2/S3-nf, S3-nf/S3, S3/S4-A, S3/S4-B-fwd, S3/S4-C-fwd.
  `score.py` is not a frozen file.

## Evidence judge
* Run with `evaluation/evidence_batch.js`: five cases per request (both systems' answers together, system names not
  given) instead of one sentence per request, with the label definitions of `server/prompts/judge.js`.
* Judge model `gemini-3.5-flash`, not the model that wrote the answers. 85 statements, 15 validation cases.
* `results/evidence_judgments_reliance_3.5.jsonl` holds an earlier, incomplete per-sentence run on Reliance. It is not
  used in any reported figure.
