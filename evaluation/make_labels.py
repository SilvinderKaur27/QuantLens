"""Compute ground truth for a split. Run AFTER predictions for that split are saved.

    python evaluation/make_labels.py --split dev|val|test

dev   -> also fits the high-risk realised-volatility threshold (per ticker, dev only).
test  -> refuses to run unless results/FROZEN.json exists and verifies.
"""
import argparse
import json
from datetime import datetime, timezone

import pandas as pd

from common import RESULTS, load_config, load_prices
from frozen import FrozenProtocolError, verify
from labels import direction_label, fit_thresholds, forward_return, realized_vol


def read_cases(split):
    p = RESULTS / "cases" / f"{split}.jsonl"
    if not p.exists():
        raise FileNotFoundError(f"{p} not found; run make_cases.py first.")
    return [json.loads(line) for line in p.read_text(encoding="utf-8").splitlines() if line.strip()]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", required=True, choices=["dev", "val", "test"])
    args = ap.parse_args(argv)
    cfg = load_config()
    if args.split == "test":
        try:
            verify()
        except FrozenProtocolError as e:
            raise SystemExit(f"REFUSED: {e}")

    prices = {t: load_prices(cfg, t)["Close"] for t in cfg["universe"]["tickers"]}
    lab = cfg["labels"]
    rows = []
    for c in read_cases(args.split):
        t, d = c["ticker"], pd.Timestamp(c["decision_date"])
        r = forward_return(prices[t], d, cfg["calendar"]["horizonSessions"])
        rv = realized_vol(prices[t], d, cfg["calendar"]["horizonSessions"], lab["tradingDays"])
        rows.append({"case_id": c["case_id"], "ticker": t, "decision_date": c["decision_date"], "split": args.split,
                     "fwd_return_5d": r, "direction_label": direction_label(r, lab["bullishAbove"], lab["bearishBelow"]),
                     "rv5": rv})
    df = pd.DataFrame(rows).dropna(subset=["fwd_return_5d", "rv5"])

    thr_path = RESULTS / "label_thresholds.json"
    if args.split == "dev":
        thr = fit_thresholds({t: g["rv5"].tolist() for t, g in df.groupby("ticker")}, lab["highRiskPercentile"])
        thr_path.write_text(json.dumps({"fitOn": "dev", "percentile": lab["highRiskPercentile"],
                                        "rv5Threshold": thr}, indent=1), encoding="utf-8")
    thr = json.loads(thr_path.read_text(encoding="utf-8"))["rv5Threshold"]
    df["rv5_threshold"] = df["ticker"].map(thr)
    df["high_risk_label"] = (df["rv5"] > df["rv5_threshold"]).astype(int)
    out = RESULTS / f"labels_{args.split}.csv"
    df.to_csv(out, index=False)
    (RESULTS / f"labels_{args.split}.meta.json").write_text(json.dumps(
        {"computedAt": datetime.now(timezone.utc).isoformat(), "rows": len(df)}), encoding="utf-8")
    print(f"{args.split}: {len(df)} labelled cases -> {out.name}")


if __name__ == "__main__":
    main()
