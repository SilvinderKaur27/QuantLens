import pytest

from confidence import build_uncertainty, classify_outlook


def t(price=110, sma50=100, rsi=60, hist=1.0):
    return {"price": price, "sma50": sma50, "rsi": rsi, "macdHistogram": hist}


def test_all_bullish_scores_100():
    o = classify_outlook(t())
    assert (o["label"], o["score"], o["signalsAvailable"]) == ("Bullish", 100, 3)


def test_two_bullish_one_bearish():
    o = classify_outlook(t(rsi=40))
    assert o["label"] == "Bullish" and o["score"] == 67


def test_all_bearish():
    o = classify_outlook(t(price=90, rsi=30, hist=-2))
    assert (o["label"], o["score"]) == ("Bearish", 100)


def test_mixed_is_neutral_with_balanced_opposition():
    # bullish, bearish, neutral -> neutral label, (1 + 2*1)/3 = 100
    o = classify_outlook(t(price=110, rsi=50, hist=-1))
    assert o["label"] == "Neutral" and o["score"] == 100


def test_two_neutral_one_bullish_is_neutral_67():
    o = classify_outlook(t(price=100, rsi=50, hist=1))
    assert o["label"] == "Neutral" and o["score"] == 67


@pytest.mark.parametrize("trend", [{}, {"price": 100}, {"price": 100, "sma50": 90},
                                   {"rsi": 50}, {"rsi": 150, "macdHistogram": None}])
def test_too_few_indicators_gives_null_score(trend):
    o = classify_outlook(trend)
    assert o["score"] is None and o["label"] == "Neutral"


def test_rsi_out_of_range_ignored():
    o = classify_outlook({"price": 110, "sma50": 100, "rsi": 150, "macdHistogram": 1})
    assert o["signalsAvailable"] == 2 and o["label"] == "Bullish" and o["score"] == 67


def test_macd_falls_back_to_line_vs_signal():
    o = classify_outlook({"price": 110, "sma50": 100, "macd": 2, "macdSignal": 1})
    assert o["signalsAvailable"] == 2 and o["label"] == "Bullish"


def test_rsi_boundaries():
    assert classify_outlook(t(rsi=55))["signals"][1]["vote"] == "bullish"
    assert classify_outlook(t(rsi=45))["signals"][1]["vote"] == "bearish"
    assert classify_outlook(t(rsi=50))["signals"][1]["vote"] == "neutral"


def test_uncertainty_components_are_separate():
    trend = {**t(), "lastBarDate": "2025-03-10"}
    o = classify_outlook(trend)
    u = build_uncertainty(trend, o, today="2025-03-14")
    assert u["dataCompleteness"] == 1.0
    assert u["dataRecencyDays"] == 4
    assert u["indicatorAgreement"] == 1.0
    assert u["conflictCount"] is None
    u2 = build_uncertainty({"price": 1}, classify_outlook({"price": 1}))
    assert u2["dataCompleteness"] == 0.25 and u2["indicatorAgreement"] is None


@pytest.mark.parametrize("missing", ["price", "sma50", "rsi", "macdHistogram"])
def test_t9_missing_indicator_adds_named_warning(missing):
    trend = {"price": 110, "sma50": 100, "rsi": 60, "macdHistogram": 1.0}
    full = classify_outlook(trend)
    assert full["warnings"] == [] and full["score"] == 100
    trend.pop(missing)
    o = classify_outlook(trend)
    assert any(f"'{missing}'" in w for w in o["warnings"])
    assert o["score"] is None or o["score"] < full["score"]
    u = build_uncertainty(trend, o)
    assert missing in u["missingIndicators"] and any(f"'{missing}'" in w for w in u["warnings"])
    assert u["dataCompleteness"] < 1
