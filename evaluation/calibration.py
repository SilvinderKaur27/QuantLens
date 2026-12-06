"""Calibration study for the Confidence Outlook alignment score.

Maps alignment score -> empirical hit rate (does the Bullish/Bearish label match the realised 5-session
direction?) fitted on dev, evaluated on val then test against the base-rate predictor.
A calibrated probability is exposed ONLY if it beats the base-rate Brier score on both held-out splits.

    python evaluation/calibration.py --splits val [test]
"""
import argparse
import json

import numpy as np
import pandas as pd

import metrics as M
from common import RESULTS
from frozen import FrozenProtocolError, verify
from runrecords import read_runs


def hits_frame(split):
    """One row per case where S0 emitted a directional label with a score."""
    labels = pd.read_csv(RESULTS / f"labels_{split}.csv").set_index("case_id")
    rows = []
    for r in read_runs(split, "S0"):
        p = r["prediction"]
        if p["direction"] in ("Bullish", "Bearish") and p.get("alignment_score") is not None and r["case_id"] in labels.index:
            rows.append({"case_id": r["case_id"], "score": int(p["alignment_score"]),
                         "hit": int(p["direction"] == labels.loc[r["case_id"], "direction_label"])})
    return pd.DataFrame(rows)


def fit(dev):
    """Laplace-smoothed hit rate per distinct score value (the score only takes a few values)."""
    mapping = {}
    for s, g in dev.groupby("score"):
        mapping[int(s)] = {"n": int(len(g)), "hits": int(g["hit"].sum()),
                           "p": float((g["hit"].sum() + 1) / (len(g) + 2))}
    return {"method": "per-score binning, Laplace smoothing (hits+1)/(n+2)", "bins": mapping,
            "base_rate": float(dev["hit"].mean()), "n": int(len(dev))}


def apply(model, scores):
    bins = model["bins"]
    return np.array([bins[int(s)]["p"] if int(s) in bins else model["base_rate"] for s in scores])


def evaluate(model, df):
    if df.empty:
        return {"n": 0}
    p = apply(model, df["score"])
    base = np.full(len(df), model["base_rate"])
    y = df["hit"].to_numpy()
    rel, ece = M.reliability(p, y, bins=10)
    return {"n": int(len(df)), "brier_calibrated": M.brier_binary(p, y), "brier_base_rate": M.brier_binary(base, y),
            "beats_base_rate": bool(M.brier_binary(p, y) < M.brier_binary(base, y)), "ece": ece,
            "observed_hit_rate": float(y.mean()),
            "by_score": {int(s): {"n": int(len(g)), "observed": float(g["hit"].mean()),
                                  "predicted": float(apply(model, [s])[0])} for s, g in df.groupby("score")}}


def reliability_plot(model, results, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(5.2, 5.2))
    ax.plot([0, 1], [0, 1], color="#888888", lw=1, ls="--", label="perfect calibration")
    colors = {"dev": "#0072B2", "val": "#D55E00", "test": "#009E73"}
    for split, res in results.items():
        pts = [(v["predicted"], v["observed"], v["n"]) for v in res.get("by_score", {}).values()]
        if pts:
            ax.scatter([p[0] for p in pts], [p[1] for p in pts], s=[20 + p[2] * 0.6 for p in pts],
                       color=colors.get(split, "#444444"), alpha=0.85, label=f"{split} (n={res['n']})")
    ax.axhline(model["base_rate"], color="#CC79A7", lw=1, label=f"dev base rate {model['base_rate']:.2f}")
    ax.set_xlim(0, 1); ax.set_ylim(0, 1)
    ax.set_xlabel("Calibrated hit probability for the alignment-score bin")
    ax.set_ylabel("Observed hit rate (direction label matched)")
    ax.set_title("Alignment score reliability (marker size ~ cases)")
    ax.legend(loc="upper left", fontsize=8, frameon=False)
    fig.tight_layout()
    fig.savefig(path, dpi=140)
    plt.close(fig)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--splits", nargs="+", default=["val"])
    args = ap.parse_args(argv)
    if "test" in args.splits:
        try:
            verify()
        except FrozenProtocolError as e:
            raise SystemExit(f"REFUSED: {e}")
    dev = hits_frame("dev")
    model = fit(dev)
    results = {"dev": evaluate(model, dev)}
    for s in args.splits:
        results[s] = evaluate(model, hits_frame(s))
    held = [results[s] for s in ("val", "test") if s in results]
    evaluated = {s for s in ("val", "test") if s in results}
    expose = evaluated == {"val", "test"} and all(r.get("beats_base_rate") for r in held)
    reason = ("Calibrated Brier beat the base rate on validation and test." if expose else
              "Withheld: " + ("test split not evaluated yet." if "test" not in evaluated else
                              "calibrated Brier did not beat the dev base-rate predictor on every held-out split."))
    doc = {"model": model, "results": results, "exposeCalibratedProbability": expose, "reason": reason,
           "target": "P(Bullish/Bearish label equals realised 5-session direction | alignment score)",
           "preliminary": True}
    (RESULTS / "calibration.json").write_text(json.dumps(doc, indent=1), encoding="utf-8")
    reliability_plot(model, results, RESULTS / "calibration_reliability.png")
    print(json.dumps({k: doc[k] for k in ("exposeCalibratedProbability", "reason")}, indent=1))
    for s, r in results.items():
        print(s, {k: (round(v, 4) if isinstance(v, float) else v) for k, v in r.items() if k != "by_score"})
    print("by score (val):", results.get("val", {}).get("by_score"))


if __name__ == "__main__":
    main()
