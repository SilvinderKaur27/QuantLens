"""Build decision-time cases: inputs only, NO outcomes.

For every (ticker, decision date) the analytics service is called with as_of=<date>, through the
real Flask routes, so the same as-of truncation code that production uses produces the inputs.
Writes results/cases/<split>.jsonl and results/thresholds.json (fit on dev).

    python evaluation/make_cases.py [--splits dev val test] [--tickers A.NS B.NS] [--limit N]
"""
import argparse
import json
import sys
from datetime import datetime, timezone

import pandas as pd

from common import RESULTS, ROOT, decision_dates, load_config, load_prices, sha256_json

sys.path.insert(0, str(ROOT / "analytics"))


def install_csv_backend(cfg, prices):
    """Serve local CSVs through data._download (honours start/end like yfinance)."""
    import data

    def fake(ticker, **kw):
        df = prices[ticker].copy()
        if kw.get("start"):
            df = df[df.index >= pd.Timestamp(kw["start"])]
        if kw.get("end"):
            df = df[df.index < pd.Timestamp(kw["end"])]
        df.index = df.index.tz_localize("Asia/Kolkata")
        return df

    data._download = fake
    data.clear_cache()


def decision_timestamp(date):
    d = pd.Timestamp(date)
    return datetime(d.year, d.month, d.day, 10, 0, tzinfo=timezone.utc).isoformat()   # 15:30 IST


def build_bundle(client, ticker, date, cfg):
    d = pd.Timestamp(date).strftime("%Y-%m-%d")
    o = client.get(f"/outlook?ticker={ticker}&as_of={d}").get_json()
    if "error" in o:
        raise RuntimeError(f"outlook {ticker} {d}: {o['error']}")
    spot = o["indicators"]["price"]
    opt = cfg["options"]
    strike = float(round(spot))
    op = client.get(f"/options?ticker={ticker}&strike={strike}&days={opt['days']}&rate={opt['rate']}"
                    f"&dividend_yield={opt['dividendYield']}&as_of={d}").get_json()
    mr = client.get(f"/marketrisk?ticker={ticker}&benchmark={cfg['universe']['benchmark']}&as_of={d}").get_json()
    for name, body in (("options", op), ("marketrisk", mr)):
        if "error" in body:
            raise RuntimeError(f"{name} {ticker} {d}: {body['error']}")
    return {"outlook": o, "options": op, "marketRisk": mr}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--splits", nargs="+", default=["dev", "val", "test"])
    ap.add_argument("--tickers", nargs="+")
    ap.add_argument("--limit", type=int, help="max cases per split (debug only)")
    args = ap.parse_args(argv)

    cfg = load_config()
    tickers = args.tickers or cfg["universe"]["tickers"]
    prices = {t: load_prices(cfg, t) for t in tickers + [cfg["universe"]["benchmark"]]}
    dates = decision_dates(cfg)
    install_csv_backend(cfg, prices)

    import app as flask_app
    client = flask_app.app.test_client()
    out_dir = RESULTS / "cases"
    out_dir.mkdir(parents=True, exist_ok=True)

    hv_dev = {}
    for split in args.splits:
        rows, n = [], 0
        for d in dates[split]:
            for t in tickers:
                if d not in prices[t].index:
                    continue
                if args.limit and n >= args.limit:
                    break
                try:
                    bundle = build_bundle(client, t, d, cfg)
                except RuntimeError as e:
                    print("skip:", e)
                    continue
                n += 1
                case = {"case_id": f"{t}|{pd.Timestamp(d):%Y-%m-%d}", "ticker": t,
                        "decision_date": f"{pd.Timestamp(d):%Y-%m-%d}", "decision_timestamp": decision_timestamp(d),
                        "split": split, "bundle": bundle}
                case["input_data_hash"] = sha256_json(bundle)
                if split == "dev":
                    hv_dev.setdefault(t, []).append(bundle["outlook"]["indicators"]["hv20"])
                rows.append(case)
        with open(out_dir / f"{split}.jsonl", "w", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r) + "\n")
        print(f"{split}: wrote {len(rows)} cases")

    if hv_dev:
        import numpy as np
        pct = cfg["labels"]["featureThresholdPercentile"]
        thr = {t: float(np.percentile([v for v in vals if v is not None], pct)) for t, vals in hv_dev.items()}
        (RESULTS / "thresholds.json").write_text(json.dumps(
            {"fitOn": "dev", "percentile": pct, "hv20Threshold": thr}, indent=1), encoding="utf-8")
        print("thresholds.json written (hv20, dev only)")


if __name__ == "__main__":
    main()
