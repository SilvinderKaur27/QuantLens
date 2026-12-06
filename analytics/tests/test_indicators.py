"""T1: indicators vs independent manual implementations on a fixed CSV fixture."""
import numpy as np
import pandas as pd
import pytest

from indicators import compute_indicators


def manual(df):
    close = df["Close"].astype(float)
    sma = close.rolling(50).mean()
    d = close.diff()
    g, l = d.clip(lower=0), -d.clip(upper=0)
    ag = g.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    al = l.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rsi = 100 - 100 / (1 + ag / al)
    ema12 = close.ewm(span=12, adjust=False, min_periods=12).mean()
    ema26 = close.ewm(span=26, adjust=False, min_periods=26).mean()
    macd = ema12 - ema26
    sig = macd.ewm(span=9, adjust=False, min_periods=9).mean()
    return sma.iloc[-1], rsi.iloc[-1], macd.iloc[-1], sig.iloc[-1], (macd - sig).iloc[-1]


def test_t1_library_matches_manual(reliance):
    got = compute_indicators(reliance)
    sma, rsi, macd, sig, hist = manual(reliance)
    assert got["sma50"] == pytest.approx(sma, abs=0.01)
    assert got["rsi"] == pytest.approx(rsi, abs=0.5)         # Wilder seed differs slightly
    assert got["macd"] == pytest.approx(macd, abs=0.5)
    assert got["macdHistogram"] == pytest.approx(got["macd"] - got["macdSignal"], abs=1e-3)
    assert 0 <= got["rsi"] <= 100
    assert got["priceVsSma50"] in {"above", "below", "equal"}
    assert got["macdMomentum"] in {"Bullish", "Bearish", "Neutral"}


def test_bollinger_matches_manual(reliance):
    close = reliance["Close"]
    mid, sd = close.tail(20).mean(), close.tail(20).std(ddof=0)
    b = compute_indicators(reliance)["bollinger"]
    assert b["middle"] == pytest.approx(mid, abs=0.01)
    assert b["upper"] == pytest.approx(mid + 2 * sd, abs=0.01)
    assert b["lower"] == pytest.approx(mid - 2 * sd, abs=0.01)
    assert b["lower"] < b["middle"] < b["upper"]


def test_volume_trend(reliance):
    v = compute_indicators(reliance)["volume"]
    avg = reliance["Volume"].tail(20).mean()
    assert v["avg20"] == pytest.approx(avg, abs=1)
    assert v["ratio"] == pytest.approx(reliance["Volume"].iloc[-1] / avg, abs=1e-3)
    assert v["trend"] in {"above average", "below average", "in line with average"}


def test_support_resistance_and_momentum(reliance):
    out = compute_indicators(reliance)
    sr = out["supportResistance"]
    assert sr["support"] == pytest.approx(reliance["Low"].tail(20).min(), abs=0.01)
    assert sr["resistance"] == pytest.approx(reliance["High"].tail(20).max(), abs=0.01)
    assert sr["support"] <= out["price"] <= sr["resistance"]
    c = reliance["Close"]
    assert out["momentum"]["roc5"] == pytest.approx(c.iloc[-1] / c.iloc[-6] - 1, abs=1e-6)
    assert out["momentum"]["roc10"] == pytest.approx(c.iloc[-1] / c.iloc[-11] - 1, abs=1e-6)


def test_short_history_rejected(reliance):
    with pytest.raises(ValueError, match="50"):
        compute_indicators(reliance.head(30))


def test_rising_series_is_bullish_by_construction():
    idx = pd.date_range("2025-01-01", periods=120, freq="B")
    close = pd.Series(np.linspace(100, 160, 120), index=idx)
    df = pd.DataFrame({"Open": close, "High": close + 1, "Low": close - 1, "Close": close,
                       "Volume": 1000})
    out = compute_indicators(df)
    assert out["priceVsSma50"] == "above" and out["rsi"] > 90


def test_hv20_matches_standalone_function(reliance):
    from historical_volatility import calculate_historical_volatility
    got = compute_indicators(reliance)["hv20"]
    assert got == pytest.approx(calculate_historical_volatility(reliance["Close"].tail(20)), abs=1e-6)
    assert 0 < got < 2
