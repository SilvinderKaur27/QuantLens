"""Attach outcomes to forward-test entries once 5 sessions have passed, and export run records / labels so
that `score.py --split forward` works.

    python evaluation/forward_score.py [--until YYYY-MM-DD]

Entries younger than 5 sessions stay unscored. Outcomes are computed here (Python), never in the logger.
"""
import argparse
import json
from collections import defaultdict

import pandas as pd

from common import RESULTS, load_config
from labels import direction_label, fit_thresholds, forward_return, realized_vol

FORWARD_DIR = RESULTS / "forward"


def mature(close: pd.Series, decision_date, horizon=5):
    t = pd.Timestamp(decision_date)
    return t in close.index and close.index.get_loc(t) + horizon < len(close)


def score_entries(entries, price_fn, thresholds, cfg):
    lab = cfg["labels"]
    h = cfg["calendar"]["horizonSessions"]
    rows, runs_by_sys, pending = [], defaultdict(list), []
    for e in entries:
        close = price_fn(e["ticker"])
        if not mature(close, e["decision_date"], h):
            pending.append(e["case_id"])
            continue
        t = pd.Timestamp(e["decision_date"])
        r = forward_return(close, t, h)
        rv = realized_vol(close, t, h, lab["tradingDays"])
        thr = thresholds.get(e["ticker"])
        rows.append({"case_id": e["case_id"], "ticker": e["ticker"], "decision_date": e["decision_date"], "split": "forward",
                     "fwd_return_5d": r, "direction_label": direction_label(r, lab["bullishAbove"], lab["bearishBelow"]),
                     "rv5": rv, "rv5_threshold": thr, "high_risk_label": int(rv > thr) if thr is not None else None})
        for run in e["runs"]:
            runs_by_sys[run["system_id"]].append({**run, "case_id": e["case_id"], "split": "forward", "ticker": e["ticker"],
                                                   "decision_timestamp": e["decision_timestamp"],
                                                   "experiment_id": f"{run['system_id']}-forward",
                                                   "input_data_hash": e["input_data_hash"], "created_at": e["decision_timestamp"]})
    return pd.DataFrame(rows), runs_by_sys, pending


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.parse_args(argv)
    cfg = load_config()
    import sys
    sys.path.insert(0, str(RESULTS.parent / "analytics"))
    from data import get_stock_data

    entries = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(FORWARD_DIR.glob("*/*.json"))]
    if not entries:
        raise SystemExit("No forward entries found. Run: node evaluation/forward_logger.js")
    thr = json.loads((RESULTS / "label_thresholds.json").read_text(encoding="utf-8"))["rv5Threshold"]
    cache = {}

    def price_fn(t):
        if t not in cache:
            cache[t] = get_stock_data(t, period="1y")["Close"]
        return cache[t]

    labels, runs, pending = score_entries(entries, price_fn, thr, cfg)
    if len(labels):
        labels.to_csv(RESULTS / "labels_forward.csv", index=False)
        (RESULTS / "labels_forward.meta.json").write_text(json.dumps({"rows": len(labels)}), encoding="utf-8")
        for sid, recs in runs.items():
            p = RESULTS / "runs" / "forward" / f"{sid}.jsonl"
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("".join(json.dumps(r) + "\n" for r in recs), encoding="utf-8")
    print(f"scored {len(labels)} entries, {len(pending)} still pending (< 5 sessions)")


if __name__ == "__main__":
    main()
