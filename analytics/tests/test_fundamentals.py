import numpy as np
import pandas as pd
import pytest

import fundamentals as fnd

D = [pd.Timestamp("2025-03-31"), pd.Timestamp("2024-03-31"), pd.Timestamp("2023-03-31")]


def frame(rows):
    return pd.DataFrame(rows, index=D).T


def payload(**over):
    p = {
        "info": {"trailingPE": 22.5, "priceToBook": 2.1},
        "financials": frame({"Total Revenue": [1200, 1000, 900], "Net Income": [150, 100, 90],
                             "Gross Profit": [480, 400, 360], "Operating Income": [240, 190, 170],
                             "EBIT": [250, 200, 180]}).T.T,
        "balance_sheet": frame({"Stockholders Equity": [1000, 900, 800], "Total Assets": [3000, 2800, 2500],
                                "Current Liabilities": [500, 450, 400], "Total Debt": [600, 650, 700]}),
        "cashflow": frame({"Free Cash Flow": [120, 90, 60]}),
    }
    p.update(over)
    return p


@pytest.fixture
def patch(monkeypatch):
    def _p(p):
        monkeypatch.setattr(fnd, "_fetch", lambda t: p)
    return _p


def test_derived_metrics_values(patch):
    patch(payload())
    r = fnd.get_fundamentals("X.NS")
    m = r["metrics"]
    assert m["pe"]["value"] == 22.5 and m["pe"]["source"].startswith("yfinance.info")
    assert m["roe"]["value"] == pytest.approx(0.15)               # 150/1000
    assert m["roce"]["value"] == pytest.approx(250 / 2500)        # EBIT / (3000-500)
    assert m["debtToEquity"]["value"] == pytest.approx(0.6)
    assert m["grossMargin"]["value"] == pytest.approx(0.4)
    assert m["netMargin"]["value"] == pytest.approx(0.125)
    assert m["revenueGrowth"]["value"] == pytest.approx(0.2)
    assert m["earningsGrowth"]["value"] == pytest.approx(0.5)
    assert m["freeCashFlowTrend"]["value"]["trend"] == "rising"
    assert m["roe"]["asOf"] == "2025-03-31"
    assert r["pointInTime"] is False and not r["warnings"]


def test_missing_data_stays_null_and_warns(patch):
    patch(payload(financials=pd.DataFrame(), balance_sheet=pd.DataFrame(), cashflow=pd.DataFrame(),
                  info={"trailingPE": 18.0}))
    r = fnd.get_fundamentals("X.NS")
    m = r["metrics"]
    assert m["pe"]["available"] is True
    for k in ("roe", "roce", "debtToEquity", "revenueGrowth", "earningsGrowth", "freeCashFlowTrend"):
        assert m[k]["value"] is None and m[k]["available"] is False
    assert any("roce" in w for w in r["warnings"])


def test_info_fallback_used_when_statements_missing(patch):
    patch(payload(financials=pd.DataFrame(), balance_sheet=pd.DataFrame(),
                  info={"returnOnEquity": 0.18, "debtToEquity": 85.0, "profitMargins": 0.1}))
    m = fnd.get_fundamentals("X.NS")["metrics"]
    assert m["roe"]["value"] == 0.18 and "info" in m["roe"]["source"]
    assert m["debtToEquity"]["value"] == pytest.approx(0.85)


def test_nan_and_negative_base_not_imputed(patch):
    fin = frame({"Total Revenue": [1200, np.nan, 900], "Net Income": [150, -50, 90]})
    patch(payload(financials=fin))
    m = fnd.get_fundamentals("X.NS")["metrics"]
    assert m["earningsGrowth"]["value"] is None          # prior base is negative
    assert m["revenueGrowth"]["value"] == pytest.approx(1200 / 900 - 1)  # NaN year dropped, not interpolated


def test_mixed_fcf(patch):
    patch(payload(cashflow=frame({"Free Cash Flow": [100, 150, 60]})))
    assert fnd.get_fundamentals("X.NS")["metrics"]["freeCashFlowTrend"]["value"]["trend"] == "mixed"


def test_everything_missing_raises(patch):
    patch({"info": {}, "financials": pd.DataFrame(), "balance_sheet": pd.DataFrame(), "cashflow": pd.DataFrame()})
    with pytest.raises(ValueError):
        fnd.get_fundamentals("X.NS")


def test_empty_ticker():
    with pytest.raises(ValueError):
        fnd.get_fundamentals("")


def test_route(client, monkeypatch):
    monkeypatch.setattr(fnd, "_fetch", lambda t: payload())
    r = client.get("/fundamentals?ticker=X.NS")
    assert r.status_code == 200 and r.get_json()["metrics"]["pe"]["available"]
    assert client.get("/fundamentals?ticker=X.NS&as_of=2024-01-01").status_code == 400
