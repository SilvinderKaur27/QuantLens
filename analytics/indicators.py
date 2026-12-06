"""Technical indicators computed from an OHLCV DataFrame (deterministic).

Existing keys (price, sma50, rsi, macd*, ...) are unchanged. Additions:
  bollinger        20-session SMA +/- 2 population std (ddof=0, the usual convention)
  volume           latest volume vs the mean of the last 20 sessions (incl. latest)
  supportResistance support = min(Low), resistance = max(High) over the last
                   20 sessions; classic pivot points from the latest bar
  hv20             annualised 20-session historical volatility (research feature)
  momentum         rate of change over 5 and 10 sessions (fractions, 0.01 = 1%)
"""
import math

import pandas as pd
import pandas_ta as ta

from historical_volatility import calculate_historical_volatility

MIN_BARS = 50
BB_PERIOD, BB_STD = 20, 2.0
SR_WINDOW = 20
VOL_WINDOW = 20


def _num(x, nd=None):
    if x is None:
        return None
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(x):
        return None
    return round(x, nd) if nd is not None else x


def compute_indicators(df: pd.DataFrame) -> dict:
    if df is None or len(df) < MIN_BARS:
        raise ValueError("At least 50 daily prices are required.")
    df = df.copy()
    close = df["Close"].astype(float)

    df["SMA_50"] = ta.sma(close, length=50)
    df["RSI_14"] = ta.rsi(close, length=14)
    macd = ta.macd(close, fast=12, slow=26, signal=9)
    if macd is None or macd.empty:
        raise ValueError("Unable to calculate MACD.")
    df = df.join(macd)
    latest = df.iloc[-1]
    needed = ["SMA_50", "RSI_14", "MACD_12_26_9", "MACDs_12_26_9", "MACDh_12_26_9"]
    if any(pd.isna(latest[n]) for n in needed):
        raise ValueError("Not enough valid data to calculate all indicators.")

    rsi = float(latest["RSI_14"])
    rsi_signal = "Overbought" if rsi > 70 else "Oversold" if rsi < 30 else "Neutral"
    px, sma50 = float(latest["Close"]), float(latest["SMA_50"])
    hist = float(latest["MACDh_12_26_9"])

    out = {
        "price": round(px, 2),
        "sma50": round(sma50, 2),
        "priceVsSma50": "above" if px > sma50 else "below" if px < sma50 else "equal",
        "rsi": round(rsi, 2),
        "rsiSignal": rsi_signal,
        "macd": round(float(latest["MACD_12_26_9"]), 4),
        "macdSignal": round(float(latest["MACDs_12_26_9"]), 4),
        "macdHistogram": round(hist, 4),
        "macdMomentum": "Bullish" if hist > 0 else "Bearish" if hist < 0 else "Neutral",
    }

    # Bollinger Bands
    mid = close.rolling(BB_PERIOD).mean().iloc[-1]
    sd = close.rolling(BB_PERIOD).std(ddof=0).iloc[-1]
    upper, lower = mid + BB_STD * sd, mid - BB_STD * sd
    width = upper - lower
    out["bollinger"] = {
        "period": BB_PERIOD, "numStd": BB_STD,
        "middle": _num(mid, 2), "upper": _num(upper, 2), "lower": _num(lower, 2),
        "percentB": _num((px - lower) / width, 4) if width and width > 0 else None,
        "bandwidth": _num(width / mid, 4) if mid else None,
        "position": "above upper band" if px > upper else
                    "below lower band" if px < lower else "inside bands",
    }

    # Volume trend
    vol = df["Volume"].astype(float)
    avg = vol.tail(VOL_WINDOW).mean()
    last_vol = float(vol.iloc[-1])
    ratio = last_vol / avg if avg and avg > 0 else None
    out["volume"] = {
        "latest": int(last_vol), "avg20": _num(avg, 0), "ratio": _num(ratio, 3),
        "trend": None if ratio is None else
                 "above average" if ratio > 1.2 else
                 "below average" if ratio < 0.8 else "in line with average",
    }

    # Support / resistance
    recent = df.tail(SR_WINDOW)
    support, resistance = float(recent["Low"].min()), float(recent["High"].max())
    h, l, c = float(latest["High"]), float(latest["Low"]), float(latest["Close"])
    pivot = (h + l + c) / 3.0
    out["supportResistance"] = {
        "method": f"{SR_WINDOW}-session rolling min(Low)/max(High); classic pivots from latest bar",
        "support": _num(support, 2), "resistance": _num(resistance, 2),
        "distanceToSupportPct": _num((px - support) / px * 100, 2),
        "distanceToResistancePct": _num((resistance - px) / px * 100, 2),
        "pivot": {"P": _num(pivot, 2), "S1": _num(2 * pivot - h, 2), "R1": _num(2 * pivot - l, 2)},
    }

    # 20-session annualised historical volatility (19 log returns, sqrt(252)); the research
    # feature used by S0/S1 and the high-risk rule. Historical, NOT implied, volatility.
    out["hv20"] = _num(calculate_historical_volatility(close.tail(20)), 6) if len(close) >= 20 else None

    # Momentum
    def roc(n):
        return _num(close.iloc[-1] / close.iloc[-1 - n] - 1.0, 6) if len(close) > n else None
    out["momentum"] = {"roc5": roc(5), "roc10": roc(10)}
    return out
