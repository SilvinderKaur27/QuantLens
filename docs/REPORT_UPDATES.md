# Report / synopsis / presentation: statements that are now out of date or newly true

**Caveat:** the Synopsis, Report and Presentation PDFs were not available to me (the only synopsis found on the machine
was an unrelated document, which I did not use). This list is derived from the build brief, `README.md`, `PROGRESS.md`
and `RESEARCH.md`. Match each item against the real wording before editing.

## Newly true (can be stated)
* Agents: **six** deterministic/LLM-assisted agents exist (technical, options, risk & scenario, market risk, fundamental, news) and all follow one contract `{agentName, status, findings, metrics, warnings}` plus `claims` with evidence references. Verified by JSON-schema tests (T8).
* The Confidence Outlook (label + 0-100 alignment score) is computed in Python (`analytics/confidence.py`) with unit tests; rule in `docs/CONFIDENCE_RULE.md` (Appendix C).
* Greeks now include Gamma, Vega, Rho; implied-volatility solver (Newton + bisection) with round-trip tests; optional dividend yield; seeded antithetic Monte Carlo validated against Black-Scholes.
* Technical additions: Bollinger Bands, volume trend, support/resistance, momentum, 20-session historical volatility.
* Fundamentals module (P/E, P/B, ROE, ROCE, D/E, margins, growth, FCF trend) with `{value, available, source, asOf}`; unavailable values stay null.
* News: ChromaDB store with `published_at <= as_of` retrieval; event extraction with a verbatim-excerpt check; unsupported events excluded.
* Conflict checker (deterministic rules) and a synthesizer with automatic numerical-fidelity and claim-id checks, one retry, and a deterministic fallback (`synthesis.mode`).
* Resilience: timeouts, bounded retries, stale-cache flag, per-agent isolation, direct Flask client (no Express self-calls).
* Tests: the "pytest planned" wording is obsolete: **251 offline tests** pass (137 + 31 Python, 73 + 10 Node); see `docs/TEST_RESULTS.md`.
* Reproducibility: `requirements.txt`, `.env.example`, `npm run setup`, `npm run dev:all`, `npm test`.
* Backtest protocol is implemented with a frozen-protocol guard, leak tests and a forward-test logger.

## Out of date (change)
* "Four agents Built" / "five agents" -> six agents plus a deterministic synthesis entry in the legacy endpoint; the old regex-based synthesis agent was replaced.
* The README/report statement that the UI shows "no confidence score" -> the UI shows the server-computed outlook and score.
* "Calculations in the frontend" (outlook rule) -> moved to Python; the client only displays.
* `/api/explain` accepted client numbers -> it now ignores them and computes everything server-side.
* `PROGRESS.md` / `PROJECT_CONTEXT.md` high-risk counts (9,904 / 4,716) disagree with the checked-in dataset (9,922 / 4,698); recompute before quoting.
* Old benchmark wording ("S0 31.30% accuracy" on the 2025 test split) refers to the legacy momentum rule on daily overlapping decision dates. The new protocol uses non-overlapping every-5-session cases and a frozen split; its numbers are in `results/` and differ in design.
* "Time to expiry" should state the days/365 vs sqrt(252) convention explicitly (now reported in every response).

## Still future scope / not evaluated (do not claim)
* Predictive accuracy, superiority of multi-agent over single-LLM or rule baselines, calibrated probability, improved event-aware risk assessment: **not demonstrated**. Results in `results/` are preliminary (small universe, one test year).
* S2, full S3 and S4-A (anything using news or fundamentals) can only be evaluated in the forward test, which needs weeks of logging.
* Evidence-support: only an automated-judge proxy was run; human annotation is pending (CSV provided).
* Historical options-chain analysis and an evidence score beyond support/unsupported labels.
