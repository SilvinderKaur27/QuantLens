"""Confidence Outlook: label + 0-100 *indicator-alignment* score.

This is a port of the rule that used to live in client/src/App.jsx
(classifyOutlook). The rule is written down in docs/CONFIDENCE_RULE.md.
The score is NOT a probability of any price move.
"""
import math
from datetime import date, datetime

SIGNALS_EXPECTED = 3
RSI_BULL, RSI_BEAR = 55.0, 45.0


def _num(x):
    if x is None or isinstance(x, bool):
        return None
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def _macd_vote(t):
    hist = _num(t.get("macdHistogram"))
    if hist is not None:
        if hist > 0:
            return "bullish"
        if hist < 0:
            return "bearish"
    macd, sig = _num(t.get("macd")), _num(t.get("macdSignal"))
    if macd is not None and sig is not None:
        if macd > sig:
            return "bullish"
        if macd < sig:
            return "bearish"
    return None


def collect_signals(trend: dict) -> list:
    """Each indicator contributes at most one vote."""
    votes = []
    price, sma = _num(trend.get("price")), _num(trend.get("sma50"))
    if price is not None and sma is not None:
        votes.append(("price_vs_sma50", "bullish" if price > sma else "bearish" if price < sma else "neutral"))
    rsi = _num(trend.get("rsi"))
    if rsi is not None and 0 <= rsi <= 100:
        votes.append(("rsi14", "bullish" if rsi >= RSI_BULL else "bearish" if rsi <= RSI_BEAR else "neutral"))
    macd = _macd_vote(trend)
    if macd:
        votes.append(("macd", macd))
    return votes


EXPECTED_KEYS = ["price", "sma50", "rsi", "macdHistogram"]


def missing_indicators(trend: dict) -> list:
    t = trend or {}
    return [k for k in EXPECTED_KEYS if _num(t.get(k)) is None]


def missing_warnings(trend: dict) -> list:
    return [f"Indicator '{k}' is missing; the alignment score is lowered or withheld accordingly."
            for k in missing_indicators(trend)]


def classify_outlook(trend: dict) -> dict:
    out = _classify(trend)
    out["warnings"] = missing_warnings(trend)
    return out


def _classify(trend: dict) -> dict:
    votes = collect_signals(trend or {})
    total = len(votes)
    bull = sum(1 for _, v in votes if v == "bullish")
    bear = sum(1 for _, v in votes if v == "bearish")
    neut = sum(1 for _, v in votes if v == "neutral")
    signals = [{"name": n, "vote": v} for n, v in votes]

    if total < 2:
        return {"label": "Neutral", "score": None, "signalsAvailable": total,
                "signalsExpected": SIGNALS_EXPECTED, "signals": signals,
                "detail": "Insufficient indicator data to classify the outlook reliably."}

    if bull >= 2 and bull > bear:
        label, support = "Bullish", bull
    elif bear >= 2 and bear > bull:
        label, support = "Bearish", bear
    else:
        label, support = "Neutral", None

    if support is not None:
        raw = support / SIGNALS_EXPECTED * 100
    else:
        raw = (neut + 2 * min(bull, bear)) / SIGNALS_EXPECTED * 100
    score = max(0, min(100, int(math.floor(raw + 0.5))))  # JS Math.round semantics

    detail = ("Bullish indicator alignment." if label == "Bullish" else
              "Bearish indicator alignment." if label == "Bearish" else
              "The available indicators are mixed or neutral.")
    return {"label": label, "score": score, "signalsAvailable": total,
            "signalsExpected": SIGNALS_EXPECTED, "signals": signals, "detail": detail}


def build_uncertainty(trend: dict, outlook: dict, today=None, conflict_count=None) -> dict:
    """Separate uncertainty components (deliberately not blended into one number)."""
    t = trend or {}
    expected_keys = EXPECTED_KEYS
    present = sum(1 for k in expected_keys if _num(t.get(k)) is not None)

    age = None
    last = t.get("lastBarDate")
    if last:
        ref = today or t.get("asOf") or date.today()
        try:
            ref_d = ref if isinstance(ref, date) and not isinstance(ref, datetime) else \
                datetime.fromisoformat(str(ref)[:10]).date()
            age = (ref_d - datetime.fromisoformat(str(last)[:10]).date()).days
        except ValueError:
            age = None

    signals = outlook.get("signals") or []
    agreement = None
    if signals:
        counts = {}
        for s in signals:
            counts[s["vote"]] = counts.get(s["vote"], 0) + 1
        agreement = round(max(counts.values()) / len(signals), 4)

    return {
        "dataCompleteness": round(present / len(expected_keys), 4),
        "dataRecencyDays": age,
        "indicatorAgreement": agreement,
        "missingIndicators": missing_indicators(t),
        "warnings": missing_warnings(t),
        "conflictCount": conflict_count,
        "notes": "Components are reported separately. conflictCount is filled by the report "
                 "pipeline (null when only the indicator outlook was computed).",
    }
