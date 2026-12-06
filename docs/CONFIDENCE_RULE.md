# Confidence Outlook rule (report Appendix C)

Implemented in `analytics/confidence.py` (`classify_outlook`), exposed at
`GET /outlook?ticker=` (Flask) and `GET /api/outlook/:ticker` (Express).
It is a port of the rule that was previously hard-coded in
`client/src/App.jsx` (`classifyOutlook`); the client now only displays the
server value. Tests: `analytics/tests/test_confidence.py`.

**The score is an indicator-alignment heuristic. It is not a probability of
any price move and has not been validated as predictive.**

## Votes (each indicator casts at most one)

| Indicator | Bullish | Bearish | Neutral | No vote |
|---|---|---|---|---|
| Price vs SMA(50) | price > SMA50 | price < SMA50 | equal | either value missing |
| RSI(14) | RSI >= 55 | RSI <= 45 | 45 < RSI < 55 | missing or outside [0, 100] |
| MACD(12,26,9) | histogram > 0 | histogram < 0 | histogram == 0 and line == signal | no histogram and no line/signal pair |

If the histogram is missing, MACD line versus signal line is used instead.

## Label

Let `n` = votes cast, `B` bullish, `R` bearish, `N` neutral.

1. `n < 2` -> label `Neutral`, **score = null** ("insufficient indicator data").
2. `B >= 2` and `B > R` -> `Bullish`.
3. `R >= 2` and `R > B` -> `Bearish`.
4. otherwise `Neutral`.

## Alignment score (0-100, integer)

Always divided by the number of *expected* votes (3), so a missing indicator
lowers the score instead of being ignored.

* Bullish / Bearish: `round(100 * supporting_votes / 3)`
* Neutral: `round(100 * (N + 2 * min(B, R)) / 3)`

`round` is round-half-up (matches JavaScript `Math.round`, as the original).

Worked examples: 3 bullish -> 100; 2 bullish + 1 bearish -> Bullish 67;
1 bullish + 1 bearish + 1 neutral -> Neutral 100 (fully "mixed");
1 bullish + 2 neutral -> Neutral 67.

Note the neutral score measures *how much the indicators agree that there is
no clear direction*, which is why a perfectly conflicted set can score 100.
Read it together with `label` and the uncertainty block.

## Uncertainty block (separate components, never blended)

| Field | Meaning |
|---|---|
| `dataCompleteness` | share of {price, SMA50, RSI, MACD histogram} that are present |
| `dataRecencyDays` | calendar days between the last price bar and today (or `as_of`) |
| `indicatorAgreement` | size of the largest vote bloc / votes cast (null when no votes) |
| `conflictCount` | number of rule-detected conflicts between agents; filled by `/api/report`, null on `/outlook` |

## Calibration

No calibrated probability is exposed. `evaluation/calibration.py` tests whether
the score maps to an empirical hit rate better than the base rate on held-out
data; `calibratedProbability` is only added to the API if it does (see
`docs/STATUS.md` for the outcome).
