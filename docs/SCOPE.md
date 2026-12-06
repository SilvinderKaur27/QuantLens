QuantLens: authoritative scope definition

Extracted from the team's own Synopsis and Report (mid-term documents, 9 and 30 pages). Where this file and any earlier brief disagree, this file wins. Save it in the repo as docs/SCOPE.md.

Title: "AI-Powered Financial Intelligence and Options Decision Support Platform with Evidence-Grounded Analysis, Uncertainty Estimation and Risk Scenario Evaluation". PEC Chandigarh, Dept. of Mathematics, Minor Project MCP511. Guide: Dr. Neeti Gauniyal.

1. One-paragraph definition

A platform that analyses one Indian stock (and the NIFTY 50) from several angles, keeps calculation (Python), interpretation (LLM) and confidence (separate, honest) apart, flags where the evidence conflicts, grounds claims in data or dated news, and tests with a leakage-free benchmark whether this structure beats a rule-only baseline and a single LLM. It is an educational decision-support tool. It does not claim to predict markets.

2. Research questions and hypotheses (to be tested, negative results are acceptable and must be reported)
Central: does combining source-grounded news with independently calculated technical and options-risk indicators improve the reliability of an AI risk assessment versus a single LLM or a quant-only baseline?
RQ1 event-aware news beyond sentiment. RQ2 agent structure at equal inputs. RQ3 conflict detection and honest confidence. RQ4 latency and cost.
H1: S2 vs S2 without event features (S4-A). Primary metric: MAE of 5-session realised volatility.
H2: S2 (single LLM) vs S3 (agents), identical inputs. Primary: evidence support rate.
H3: S3 vs S3 without conflict reporting (S4-C). Primary: Brier score on a defined binary target.
H4: cost. Primary: median and p95 latency, cost per assessment.
3. Components: required end state
ID	Component	Required
FR1-FR4	Prices (yfinance), SMA50/RSI14/MACD, log returns, annualised vol, Black-Scholes call/put, Delta, Theta/day, five scenarios (-10,-5,0,+5,+10 %)	Built; must be validated against T1-T3
FR5	Agents: Technical, Options, Risk & Scenario, Market Risk (report) plus News & Event and Fundamental (synopsis)	All six real, common contract
FR6	Confidence Outlook (label + 0-100 alignment score, stock and NIFTY 50), explicitly not a probability	Built; rule documented
FR7	Dashboard (design done separately by the student)	Built
FR8	Dated news with source and timestamp; vector retrieval (MiniLM + ChromaDB)	Build, or document the data-source limit honestly
FR9	Fundamentals (P/E, ROE, ROCE, D/E, margins, growth, cash flow) where data exists	Build, nulls never imputed
FR10	Synthesizer, conflict checker, retry and fallback	Build
FR11	Backtest with the five-session rule; benchmark runner S0 to S4	Build and run
FR12	Gamma, Vega, Rho	Build
Extra (synopsis)	Bollinger Bands, volume, momentum, support/resistance, Monte Carlo pricing, implied volatility, put-call ratio and open interest (only if option-chain data is available), watchlist, evidence/news/history views	Build; options-market features degrade gracefully

Uncertainty is reported as separate quantities (report Sec. 3.3): directional label, probability of a defined outcome, indicator agreement, strength of evidence, missing information, conflicting evidence. A probability is shown only if it is statistically validated.

4. Benchmark protocol (frozen before the test period is touched)
Cases: 5-10 liquid NSE stocks chosen by a stated liquidity rule, plus NIFTY 50; fixed past period; decision time t per case; inputs dated <= t only.
Outcome: five-session return R(t,5); Bullish if > +1 %, Bearish if < -1 %, else Neutral. High-risk label: realised volatility above a threshold fitted on training data only. Outcomes hidden until predictions are saved.
Split: chronological development / validation / held-out test with a purge gap.
Systems: S0 rule-based quant; S1 one Gemini call, same numbers; S2 = S1 + dated news; S3 = multi-agent with S2 inputs; S4-A no event features, S4-B one agent removed, S4-C no conflict reporting.
Metrics: accuracy, macro-F1; volatility MAE; Brier, log loss, reliability plot (only for valid probabilities); precision/recall/F1 for risk events; evidence support / coverage / unsupported-claim rate; numerical error vs independent reference; median and p95 latency, cost, failure and invalid-output rate. Paired comparisons, bootstrap CIs, repeated LLM runs. Without enough cases, results are labelled preliminary, no significance claimed.
Record per run (Appendix B): experiment_id, ticker, decision_timestamp, system_id, prompt_version, model_version, input_data_hash, prediction, probabilities, risk_flags, evidence_references, latency_ms, estimated_cost.
If historical news cannot be sourced, S2/S3/S4-A are evaluated only through a forward test (log now, score after five sessions), and the report says so.
5. Test plan (report Table 9.1): all must be run and recorded

T1 SMA/RSI/MACD vs independent reference. T2 Black-Scholes S=K=100, T=1, r=0.05, sigma=0.2: C=10.4506, P=5.5735, parity C-P=4.8771. T3 Delta call 0.6368, put -0.3632; call Theta -6.414/yr (about -0.0176/day); finite-difference agreement. T4 invalid ticker / short history. T5 sigma<=0 or T<=0. T6 rate 5 % -> 0.05. T7 orchestrator with one failing agent keeps the others. T8 agent contract fields. T9 Confidence Outlook with a missing indicator lowers or withholds the score.

6. Items the report left "to confirm from code" (Appendix D). Answer each from the actual code, in docs/CODE_CONFIRMATIONS.md

RSI smoothing (Wilder vs simple); EMA initialisation for MACD; adjusted vs raw closes; time-to-expiry convention (days/365 vs 252); Theta scaling; the exact Confidence Outlook score formula; full list of API routes (the report lists POST /api/analysis/run, the code has POST /api/agents/run: reconcile).

7. Deliverables

Working application with verified calculations; quant-only and single-LLM baselines; dated event extraction and event-aware news module (or documented data limit); benchmark spec, scripts and saved records; main comparison table and ablation table filled from real runs; a report stating results including negative ones, and limitations; status documents mapping every claim in the Synopsis/Report/Presentation to its true state.

8. Rules

Python calculates; the LLM never changes numbers; no fabricated results; no market-prediction, profit or advice claims; the alignment score is never shown as a probability; the test period is not tuned on; secrets stay in .env.