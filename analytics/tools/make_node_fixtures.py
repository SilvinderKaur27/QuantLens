"""Regenerate server/test/fixtures/*.json from the real Flask engine run on the
offline CSV fixtures, so Node tests consume genuine engine output.
Run from analytics/:  python tools/make_node_fixtures.py"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

import pandas as pd

import data
import fundamentals as fnd
from conftest import load_fixture

OUT = Path(__file__).resolve().parents[2] / "server" / "test" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)

frames = {"RELIANCE.NS": load_fixture("reliance_2025.csv"), "^NSEI": load_fixture("nsei_2025.csv")}


def fake(ticker, **kw):
    df = frames.get(ticker, pd.DataFrame()).copy()
    if len(df):
        df.index = df.index.tz_localize("Asia/Kolkata")
    return df


data._download = fake
D = lambda d: pd.DataFrame(d, index=[pd.Timestamp("2025-03-31"), pd.Timestamp("2024-03-31"), pd.Timestamp("2023-03-31")]).T
fnd._fetch = lambda t: {
    "info": {"trailingPE": 22.5, "priceToBook": 2.1},
    "financials": D({"Total Revenue": [1200, 1000, 900], "Net Income": [150, 100, 90], "Gross Profit": [480, 400, 360],
                     "Operating Income": [240, 190, 170], "EBIT": [250, 200, 180]}),
    "balance_sheet": D({"Stockholders Equity": [1000, 900, 800], "Total Assets": [3000, 2800, 2500],
                        "Current Liabilities": [500, 450, 400], "Total Debt": [600, 650, 700]}),
    "cashflow": D({"Free Cash Flow": [120, 90, 60]}),
}

import app as a
c = a.app.test_client()
get = lambda url: c.get(url).get_json()
fixtures = {
    "outlook_reliance": get("/outlook?ticker=RELIANCE.NS"),
    "options_reliance": get("/options?ticker=RELIANCE.NS&strike=1400&days=30&rate=0.05"),
    "marketrisk_reliance": get("/marketrisk?ticker=RELIANCE.NS&benchmark=^NSEI"),
    "fundamentals_x": get("/fundamentals?ticker=RELIANCE.NS"),
}
for name, body in fixtures.items():
    (OUT / f"{name}.json").write_text(json.dumps(body, indent=1), encoding="utf-8")
    print("wrote", name)
