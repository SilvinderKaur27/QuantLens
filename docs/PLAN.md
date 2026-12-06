# QuantLens build plan

Repo: `Prot-main (1)/Prot-main` (the newer copy: Synthesis agent, historical dataset, S0 baseline and an S1 pilot already exist).
Python 3.12 venv: `.venv312`. Node 26. Express 5. React 19 / Vite.

## Reconciling the brief with the repo as found

The build brief was written against an older snapshot. Verified differences:

| Brief says | Repo actually has | Consequence |
|---|---|---|
| Market Risk / Risk Scenario agents are stubs | They are implemented (rule-based), plus a regex-based `synthesisAgent.js`; orchestrator runs 5 agents | Rewrite them to the new contract and metrics; replace the keyword-counting synthesis with the Phase 4 synthesizer |
| No `requirements.txt`, no server start script | Both exist (`requirements.txt` is a full `pip freeze`, no scikit-learn/chromadb; `csv-parse` missing from `server/package.json`) | Make the manifests honest and minimal |
| `ai.js` throws at import if key missing | The key is read inside `askAI`, so it is already lazy | Defect 5 is already fixed; keep it lazy and add a test |
| `server/evaluation/runBenchmark.js` + results exist | **Correction:** they ARE present (`server/evaluation/runBenchmark.js`, `plotBenchmark.py`, `results/benchmark_*`; an earlier version of this row wrongly said they were absent). They are a pre-protocol single-LLM vs early-agent latency and completeness comparison and are marked LEGACY / do not cite. `server/benchmark/runS1.js` (20-row pilot) and `analytics/run_s0_baseline.py` are also legacy | Keep as legacy, superseded by `evaluation/` + `results/` |
| `/api/explain` accepts client numbers | Worse: it requires `analysis.agents` from the client, but the current UI does not send it, so the call returns 400 | Server computes everything; client sends only `ticker/strike/days/rate` |
| Backtest from scratch | `analytics/data/historical/*` (gitignored, regenerable): 10 instruments, 2020-2025, labels, train/val/test splits, daily (overlapping) decision dates | Reuse the raw OHLCV; the new protocol uses non-overlapping decision dates every 5 sessions |
| Synopsis / report PDFs in `docs/source/` | **Not available.** The only "synopsis" PDF found on the machine is unrelated (a nursing study); I did not use it | Everything is built from the brief and `RESEARCH.md`. Report-table references (Table 4.2, 9.1, 10.1, 10.2, Appendix B/C) are followed by name; `docs/REPORT_UPDATES.md` is therefore written against the brief and must be checked against the real report |

Facts that constrain the evaluation, stated up front:

* The S0 rule was already run on the 2025 test split before this work (`PROGRESS.md`). S0 has no fitted parameters apart from the training-period volatility quantile, so it is not tuned on test, but the test period is **not pristine**. The new `FROZEN.json` protocol is applied to everything run from now on and the earlier S0 run is disclosed in `docs/LIMITATIONS.md`.
* The data end at 2025-12-31 and today is later, so a real forward test is feasible.
* Free sources cannot supply dated historical news for NSE stocks (investigated in Phase 3). News systems are therefore forward-only.

## Phases (commit after each)

0. Hygiene: central config, direct Flask client (no self-calls), health aggregate, `.env.example`, dependency manifests, run scripts, README, `docs/API.md`, stale UI text.
1. Quant engine: Greeks, IV solver, dividend yield, Monte Carlo, more indicators, `confidence.py` outlook + uncertainty block, `data.py` as-of refactor, offline tests (T1, T4-T6), client consumes server outlook.
2. Fundamentals (`fundamentals.py`, `/fundamentals`, `fundamentalAgent.js`).
3. News: source investigation, ChromaDB store with as-of filtering, event extraction with verbatim-excerpt check, `newsAgent.js`.
4. Agents, claims, conflict checker, synthesizer with fidelity and claim-id checks, resilience layer, `POST /api/report`.
5. Evaluation: frozen protocol, labels, S0-S4, metrics, calibration, evidence evaluation, forward logger, tables.
6. Dashboard backend endpoints, report persistence, `client/src/api.js`.
7. Test consolidation, docs, handover.

## Design decisions

* Agents receive an injected `services` object (`analytics`, `llm`, `news`) so every agent is unit-testable offline.
* Historical S3 uses the quantitative agents only (technical, options, riskScenario, marketRisk) fed point-in-time data via `as_of`. It is called **S3q** and is not the full system. Fundamentals have no point-in-time source, and news has no historical source. The full S3 runs forward-only.
* LLM calls are cached by hash of (model, prompt version, prompt, inputs) so runs are resumable and idempotent.
* No probability is exposed for the alignment score unless it beats the base-rate Brier score on held-out data.
