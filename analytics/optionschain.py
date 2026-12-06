"""Best-effort options-chain summary from yfinance. Never fabricated: tickers without option data return
available=False. Implied volatility is solved from the market price with our own solver (blackscholes.py)."""
import math
from datetime import date, datetime

import yfinance as yf

import blackscholes as bs


def _fetch(ticker):
    """Network choke point (tests patch this). Returns (spot, [(expiry, calls_df, puts_df), ...])."""
    t = yf.Ticker(ticker)
    exps = list(t.options or [])
    chains = []
    for e in exps[:3]:
        oc = t.option_chain(e)
        chains.append((e, oc.calls, oc.puts))
    hist = t.history(period="5d")
    spot = float(hist["Close"].iloc[-1]) if len(hist) else None
    return spot, chains


def _f(x):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def _mid(row):
    bid, ask, last = _f(row.get("bid")), _f(row.get("ask")), _f(row.get("lastPrice"))
    if bid and ask and bid > 0 and ask >= bid:
        return (bid + ask) / 2, "mid(bid,ask)"
    return (last, "lastPrice") if last and last > 0 else (None, None)


def summarize_chain(ticker, rate=0.065, today=None):
    ticker = ticker.strip().upper()
    spot, chains = _fetch(ticker)
    if not chains or spot is None:
        return {"ticker": ticker, "available": False, "reason": "No listed option data returned by the data source.",
                "source": "yfinance"}
    today = today or date.today()
    out = []
    for expiry, calls, puts in chains:
        days = (datetime.strptime(expiry, "%Y-%m-%d").date() - today).days
        coi = float(calls["openInterest"].fillna(0).sum()) if len(calls) else 0.0
        poi = float(puts["openInterest"].fillna(0).sum()) if len(puts) else 0.0
        cv = float(calls["volume"].fillna(0).sum()) if len(calls) else 0.0
        pv = float(puts["volume"].fillna(0).sum()) if len(puts) else 0.0
        item = {"expiry": expiry, "daysToExpiry": days, "callOpenInterest": coi, "putOpenInterest": poi,
                "putCallRatioOI": round(poi / coi, 4) if coi > 0 else None,
                "putCallRatioVolume": round(pv / cv, 4) if cv > 0 else None, "atm": None}
        if days > 0 and len(calls):
            k = calls.iloc[(calls["strike"] - spot).abs().argsort()[:1]].iloc[0]
            price, how = _mid(k)
            if price:
                try:
                    iv = bs.implied_volatility(price, spot, float(k["strike"]), days / 365.0, rate, "call")
                except ValueError as e:
                    iv, how = None, f"IV not solvable: {e}"
                item["atm"] = {"strike": float(k["strike"]), "price": price, "priceSource": how, "impliedVolatility": iv,
                               "sourceReportedIV": _f(k.get("impliedVolatility")), "rate": rate}
        out.append(item)
    return {"ticker": ticker, "available": True, "spot": spot, "expiries": out, "source": "yfinance",
            "note": "Market option prices; implied volatility solved with the project's Black-Scholes solver "
                    "(European assumption; Indian single-stock options are physically settled with different conventions)."}
