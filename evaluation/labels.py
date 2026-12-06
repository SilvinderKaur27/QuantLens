"""Ground truth. Computed ONLY from closes after the decision date; never imported by anything
that produces predictions. Run it after predictions are saved (see score.py / freeze.py)."""
import math

import numpy as np
import pandas as pd

TRADING_DAYS = 252


def forward_return(close: pd.Series, t, horizon=5):
    """R(t,h) = (P(t+h) - P(t)) / P(t), h counted in the instrument's own sessions (Eq. 10)."""
    pos = close.index.get_loc(t)
    if pos + horizon >= len(close):
        return None
    return float(close.iloc[pos + horizon] / close.iloc[pos] - 1.0)


def realized_vol(close: pd.Series, t, horizon=5, trading_days=TRADING_DAYS):
    """Std (ddof=1) of the h simple daily returns after t, annualised."""
    pos = close.index.get_loc(t)
    if pos + horizon >= len(close):
        return None
    window = close.iloc[pos: pos + horizon + 1].pct_change().dropna()
    if len(window) < 2:
        return None
    return float(window.std(ddof=1) * math.sqrt(trading_days))


def direction_label(r, up=0.01, down=-0.01):
    if r is None or (isinstance(r, float) and math.isnan(r)):
        return None
    return "Bullish" if r > up else "Bearish" if r < down else "Neutral"


def fit_thresholds(values_by_ticker: dict, percentile=75):
    """Per-ticker percentile of dev-period values. Fit on dev ONLY."""
    return {t: float(np.percentile(v, percentile)) for t, v in values_by_ticker.items() if len(v)}
