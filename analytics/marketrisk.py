"""Stock-vs-benchmark risk metrics (deterministic)."""
import math

import numpy as np
import pandas as pd

TRADING_DAYS = 252


def _ann_vol(returns: pd.Series):
    if len(returns) < 3:
        return None
    return float(returns.std(ddof=1) * math.sqrt(TRADING_DAYS))


def compute_market_risk(stock: pd.DataFrame, bench: pd.DataFrame, window: int = 60) -> dict:
    s = stock["Close"].astype(float).rename("stock")
    b = bench["Close"].astype(float).rename("bench")
    both = pd.concat([s, b], axis=1, join="inner").dropna()
    if len(both) < 30:
        raise ValueError("Fewer than 30 overlapping sessions between stock and benchmark.")
    rets = both.pct_change().dropna()
    w = rets.tail(window)
    if len(w) < 20:
        raise ValueError("Not enough overlapping returns for market-risk metrics.")

    var_b = float(w["bench"].var(ddof=1))
    cov = float(w["stock"].cov(w["bench"]))
    beta = cov / var_b if var_b > 0 else None
    corr = float(w["stock"].corr(w["bench"]))

    def period_ret(series, n):
        return float(series.iloc[-1] / series.iloc[-1 - n] - 1.0) if len(series) > n else None

    rel = {}
    for n in (20, 60):
        sr, br = period_ret(both["stock"], n), period_ret(both["bench"], n)
        rel[f"stock_ret_{n}d"] = sr
        rel[f"bench_ret_{n}d"] = br
        rel[f"relative_{n}d"] = None if sr is None or br is None else sr - br

    sv, bv = _ann_vol(w["stock"]), _ann_vol(w["bench"])
    s20, b20 = rel["stock_ret_20d"], rel["bench_ret_20d"]
    direction = None
    if s20 is not None and b20 is not None:
        direction = "agree" if (s20 > 0) == (b20 > 0) else "disagree"

    def r(x, n=6):
        return None if x is None or not math.isfinite(x) else round(x, n)

    return {
        "windowSessions": int(len(w)),
        "overlapSessions": int(len(both)),
        "beta": r(beta), "correlation": r(corr),
        "stockVolatility": r(sv), "benchmarkVolatility": r(bv),
        "volatilityRatio": r(sv / bv) if sv and bv else None,
        **{k: r(v) for k, v in rel.items()},
        "direction20d": direction,
        "lastBarDate": both.index[-1].strftime("%Y-%m-%d"),
    }
