"""Fundamental metrics from yfinance. Nothing is imputed.

Every metric is {value, available, source, asOf}. Unavailable data stays
None with an entry in ``warnings``. yfinance exposes only the *latest*
snapshot of ``info`` and a few recent annual statements, so fundamentals are
NOT point-in-time and must not be used in historical backtests.
"""
import math
from datetime import datetime, timezone

import pandas as pd
import yfinance as yf

NOT_POINT_IN_TIME = ("Fundamentals are the latest snapshot available from yfinance, not "
                     "point-in-time data. Do not use them for historical backtesting.")


def _fetch(ticker):
    """Network choke point (tests monkeypatch this)."""
    t = yf.Ticker(ticker)
    return {"info": t.info or {}, "financials": t.financials,
            "balance_sheet": t.balance_sheet, "cashflow": t.cashflow}


def _finite(x):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def _row(df, names):
    """First matching row as a Series (latest period first), NaN dropped."""
    if df is None or not hasattr(df, "index") or df.empty:
        return None
    for name in names:
        if name in df.index:
            s = pd.to_numeric(df.loc[name], errors="coerce").dropna()
            if len(s):
                s = s.copy()
                s.index = pd.to_datetime(s.index)
                return s.sort_index(ascending=False)
    return None


def _metric(value, source, as_of):
    value = _finite(value)
    return {"value": None if value is None else round(value, 6),
            "available": value is not None,
            "source": source if value is not None else None,
            "asOf": as_of if value is not None else None}


def _date(ts):
    return pd.Timestamp(ts).strftime("%Y-%m-%d")


def _ratio(num, den, label):
    """Latest-period ratio of two statement rows (same period required)."""
    if num is None or den is None:
        return None, None
    common = num.index.intersection(den.index)
    if not len(common):
        return None, None
    d = common.max()
    if den[d] == 0:
        return None, None
    return float(num[d]) / float(den[d]), _date(d)


def _growth(series):
    if series is None or len(series) < 2:
        return None, None
    latest, prior = float(series.iloc[0]), float(series.iloc[1])
    if prior <= 0:      # growth from a non-positive base is not meaningful
        return None, None
    return latest / prior - 1.0, _date(series.index[0])


def get_fundamentals(ticker: str) -> dict:
    ticker = (ticker or "").strip().upper()
    if not ticker:
        raise ValueError("Ticker is required.")
    raw = _fetch(ticker)
    info, fin, bs, cf = raw["info"], raw["financials"], raw["balance_sheet"], raw["cashflow"]
    snap = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    warnings, m = [], {}

    def put(name, value, source, as_of, why):
        m[name] = _metric(value, source, as_of)
        if not m[name]["available"]:
            warnings.append(f"{name} unavailable: {why}")

    revenue = _row(fin, ["Total Revenue", "Operating Revenue"])
    net_inc = _row(fin, ["Net Income", "Net Income Common Stockholders"])
    gross = _row(fin, ["Gross Profit"])
    op_inc = _row(fin, ["Operating Income", "EBIT"])
    ebit = _row(fin, ["EBIT", "Operating Income"])
    equity = _row(bs, ["Stockholders Equity", "Common Stock Equity", "Total Equity Gross Minority Interest"])
    assets = _row(bs, ["Total Assets"])
    cur_liab = _row(bs, ["Current Liabilities", "Total Current Liabilities"])
    debt = _row(bs, ["Total Debt"])
    fcf = _row(cf, ["Free Cash Flow"])

    put("pe", info.get("trailingPE"), "yfinance.info.trailingPE", snap, "no trailing P/E (e.g. negative earnings)")
    put("pb", info.get("priceToBook"), "yfinance.info.priceToBook", snap, "no price-to-book in info")

    v, d = _ratio(net_inc, equity, "roe")
    if v is not None:
        put("roe", v, "derived: Net Income / Stockholders Equity (annual)", d, "")
    else:
        put("roe", info.get("returnOnEquity"), "yfinance.info.returnOnEquity", snap, "no statements and no info value")

    ce = None
    if assets is not None and cur_liab is not None:
        common = assets.index.intersection(cur_liab.index)
        if len(common):
            ce = pd.Series({d_: assets[d_] - cur_liab[d_] for d_ in common}).sort_index(ascending=False)
    v, d = _ratio(ebit, ce, "roce")
    put("roce", v, "derived: EBIT / (Total Assets - Current Liabilities) (annual)", d,
        "needs EBIT, total assets and current liabilities")

    v, d = _ratio(debt, equity, "d/e")
    if v is not None:
        put("debtToEquity", v, "derived: Total Debt / Stockholders Equity (annual)", d, "")
    else:
        de = _finite(info.get("debtToEquity"))
        put("debtToEquity", None if de is None else de / 100.0,
            "yfinance.info.debtToEquity / 100", snap, "no balance-sheet debt and no info value")

    for name, num, key in (("grossMargin", gross, "grossMargins"),
                           ("operatingMargin", op_inc, "operatingMargins"),
                           ("netMargin", net_inc, "profitMargins")):
        v, d = _ratio(num, revenue, name)
        if v is not None:
            put(name, v, f"derived: {name} numerator / Total Revenue (annual)", d, "")
        else:
            put(name, info.get(key), f"yfinance.info.{key}", snap, "no statement data and no info value")

    v, d = _growth(revenue)
    put("revenueGrowth", v, "derived: latest vs prior annual Total Revenue", d, "needs two annual revenue values")
    v, d = _growth(net_inc)
    put("earningsGrowth", v, "derived: latest vs prior annual Net Income (prior must be > 0)", d,
        "needs two annual positive net-income values")

    if fcf is not None and len(fcf) >= 2:
        vals = [float(x) for x in fcf.iloc[:3]]            # latest first
        chron = vals[::-1]
        diffs = [b - a for a, b in zip(chron, chron[1:])]
        trend = "rising" if all(x > 0 for x in diffs) else "falling" if all(x < 0 for x in diffs) else "mixed"
        m["freeCashFlowTrend"] = {"value": {"trend": trend, "latestFirst": [round(x, 2) for x in vals]},
                                  "available": True,
                                  "source": "yfinance cashflow 'Free Cash Flow' (annual)",
                                  "asOf": _date(fcf.index[0])}
    else:
        m["freeCashFlowTrend"] = {"value": None, "available": False, "source": None, "asOf": None}
        warnings.append("freeCashFlowTrend unavailable: fewer than two annual free-cash-flow values")

    if not any(x["available"] for x in m.values()):
        raise ValueError(f"No fundamental data available for '{ticker}'.")
    return {"ticker": ticker, "metrics": m, "warnings": warnings,
            "pointInTime": False, "note": NOT_POINT_IN_TIME, "retrievedAt": snap}
