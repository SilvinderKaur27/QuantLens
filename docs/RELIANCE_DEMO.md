# QuantLens: Reliance (RELIANCE.NS)

## Predictions made on 7 December 2026, after market close

Close: ₹1339. Question: the direction over the next five trading sessions.

| System | Description | Answer | Bullish / Bearish / Neutral | High-risk probability |
|---|---|---|---|---|
| S0 | Rules only | Neutral | none | flag: no |
| S1 | One LLM call on the numbers | Neutral | 35 / 35 / 30 % | 25 % |
| S2 | S1 plus news | Neutral | 36 / 30 / 34 % | 35 % |
| S3 | All agents | Neutral | 35 / 35 / 30 % | 40 % |
| S3-nf | All agents except fundamentals | Neutral | 35 / 35 / 30 % | 40 % |
| S4-A | All agents except news | Neutral | 35 / 35 / 30 % | 20 % |
| S4-B-fwd | All agents except market risk | Neutral | 38 / 32 / 30 % | 20 % |
| S4-C-fwd | All agents, no conflict checker | Neutral | 35 / 25 / 40 % | 20 % |

* **These are not yet scored.** The outcome is due after the close on 14 December 2026. A move above +1 % counts as
  Bullish, below -1 % as Bearish, otherwise Neutral.
* Most systems answered "Neutral" while giving Neutral the lowest probability, so the probabilities should not be relied on.

## Past performance on Reliance (13 test cases from 2025)

| System | Correct |
|---|---|
| S0, rules | 3 of 13 |
| S1, one LLM call | 4 of 13 |
| S3q, number-based agents | 5 of 13 |
| S4-B, without market risk agent | 3 of 13 |
| S4-C, without conflict checker | 4 of 13 |

Always answering "Neutral" would have scored 7 of 13. Thirteen cases are too few to rank the systems.

## All nine stocks (120 test cases from 2025)

| System | Accuracy |
|---|---|
| S1, one LLM call | 37.5 % |
| S3q, number-based agents | 34.2 % |
| S4-B, without market risk agent | 30.8 % |
| S4-C, without conflict checker | 34.2 % |

**Conclusion:** no evidence that the agents improve direction accuracy over a single LLM call.

## Limits
* The full multi-agent system (S3) and the news versions have no scored results.
* Evidence-support judging is partial (15 validation cases, none from the test split). See
  `docs/UPDATE_FOR_REPORT_PPT_PAPER.md`, section 3.
* Results are preliminary: one test year, overlapping cases, and the model may have seen the period in training.
* Some S4 answers were recorded after the test labels were computed (the systems are not given the labels). See
  `docs/PROTOCOL_AMENDMENT.md`.
