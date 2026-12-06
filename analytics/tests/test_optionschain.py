from datetime import date

import pandas as pd
import pytest

import blackscholes as bs
import optionschain as oc


def frames(price_iv=0.25, spot=100.0, days=30):
    T = days / 365.0
    strikes = [90, 100, 110]
    mk = lambda kind: pd.DataFrame({
        "strike": strikes,
        "bid": [bs.price(spot, k, T, 0.065, price_iv, kind) - 0.05 for k in strikes],
        "ask": [bs.price(spot, k, T, 0.065, price_iv, kind) + 0.05 for k in strikes],
        "lastPrice": [1.0] * 3, "openInterest": [100, 300, 50], "volume": [10, 20, 5], "impliedVolatility": [0.3] * 3})
    return mk("call"), mk("put")


def test_unavailable_never_faked(monkeypatch):
    monkeypatch.setattr(oc, "_fetch", lambda t: (100.0, []))
    r = oc.summarize_chain("NOPE.NS")
    assert r["available"] is False and "reason" in r and "expiries" not in r


def test_chain_summary_and_iv_from_market_price(monkeypatch):
    c, p = frames()
    monkeypatch.setattr(oc, "_fetch", lambda t: (100.0, [("2026-01-30", c, p)]))
    r = oc.summarize_chain("X.NS", today=date(2025, 12, 31))
    e = r["expiries"][0]
    assert e["daysToExpiry"] == 30 and e["callOpenInterest"] == 450 and e["putOpenInterest"] == 450
    assert e["putCallRatioOI"] == 1.0 and e["putCallRatioVolume"] == 1.0
    assert e["atm"]["strike"] == 100 and e["atm"]["impliedVolatility"] == pytest.approx(0.25, abs=1e-4)
    assert e["atm"]["sourceReportedIV"] == 0.3        # source IV reported separately, not substituted


def test_unsolvable_iv_is_null_with_reason(monkeypatch):
    c, p = frames()
    c["bid"] = c["ask"] = 500.0                        # above the spot: violates no-arbitrage
    monkeypatch.setattr(oc, "_fetch", lambda t: (100.0, [("2026-01-30", c, p)]))
    a = oc.summarize_chain("X.NS", today=date(2025, 12, 31))["expiries"][0]["atm"]
    assert a["impliedVolatility"] is None and "not solvable" in a["priceSource"]
