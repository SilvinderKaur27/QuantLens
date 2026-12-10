"""Score systems against labels for one split.

    python evaluation/score.py --split val --systems S0 S0m S1 S3q S4-B S4-C

Predictions must already be saved in results/runs/<split>/<system>.jsonl. Labels are read from
results/labels_<split>.csv (make_labels.py); for the test split the label file must have been created
AFTER every scored run record (outcomes never precede predictions).
"""
import argparse
import json
import math
from collections import defaultdict

import numpy as np
import pandas as pd

import metrics as M
from common import RESULTS, load_config
from runrecords import read_runs

CLASS_ORDER = M.CLASSES   # Bearish, Neutral, Bullish


def load_labels(split):
    p = RESULTS / f"labels_{split}.csv"
    if not p.exists():
        raise SystemExit(f"{p.name} missing: run make_labels.py --split {split} after predictions are saved.")
    return pd.read_csv(p).set_index("case_id")


def check_label_order(split, records):
    """Test discipline: labels must have been computed after the last prediction was created."""
    meta = RESULTS / f"labels_{split}.meta.json"
    if split != "test" or not meta.exists():
        return None
    computed = json.loads(meta.read_text(encoding="utf-8"))["computedAt"]
    late = [r for r in records if r.get("created_at") and r["created_at"] > computed]
    return {"labelsComputedAt": computed, "recordsCreatedAfterLabels": len(late)}


def valid_direction_probs(rec):
    pr = (rec.get("probabilities") or {}).get("direction")
    if not pr:
        return None
    try:
        v = [float(pr[c]) for c in CLASS_ORDER]
    except (KeyError, TypeError, ValueError):
        return None
    s = sum(v)
    if any(x < 0 or x > 1 for x in v) or abs(s - 1) > 0.01:
        return None
    return [x / s for x in v]


def system_table(records, labels, base_rates):
    primary = [r for r in records if r.get("repeat", 0) == 0 and r["case_id"] in labels.index]
    ok = [r for r in primary if not r.get("error") and not r.get("invalid") and r.get("prediction")]
    out = {"n_cases": len(primary), "n_valid": len(ok)}
    out.update(M.failure_rates(primary))
    if not ok:
        return out
    y = [labels.loc[r["case_id"], "direction_label"] for r in ok]
    pred = [r["prediction"]["direction"] for r in ok]
    out["accuracy"] = M.accuracy(y, pred)
    out["macro_f1"] = M.macro_f1(y, pred)
    y_all = [labels.loc[r["case_id"], "direction_label"] for r in primary]
    pred_all = [(r["prediction"] or {}).get("direction") if not r.get("error") and not r.get("invalid") else None for r in primary]
    out["accuracy_strict"] = float(np.mean([a == b for a, b in zip(y_all, pred_all)]))
    out["per_class"] = M.per_class(y, pred)
    out["confusion_matrix"] = M.confusion_matrix(y, pred).tolist()
    yr = [int(labels.loc[r["case_id"], "high_risk_label"]) for r in ok]
    pr = [int(bool(r["prediction"].get("high_risk"))) for r in ok]
    out["risk"] = M.binary_prf(yr, pr)
    rv = [labels.loc[r["case_id"], "rv5"] for r in ok]
    pv = [r["prediction"].get("predicted_volatility_5d", np.nan) for r in ok]
    out["volatility_mae"] = M.volatility_mae(rv, [np.nan if v is None else v for v in pv])

    probs = [(r, valid_direction_probs(r)) for r in ok]
    probs = [(r, p) for r, p in probs if p is not None]
    if probs:
        P = [p for _, p in probs]
        Y = [labels.loc[r["case_id"], "direction_label"] for r, _ in probs]
        out["n_with_probabilities"] = len(probs)
        out["brier_direction"] = M.brier_multiclass(P, Y)
        out["log_loss_direction"] = M.log_loss_multiclass(P, Y)
        out["brier_direction_base_rate"] = M.base_rate_brier_multiclass(base_rates["direction_train"], Y)
        conf = [max(p) for p in P]
        correct = [int(CLASS_ORDER[int(np.argmax(p))] == y) for p, y in zip(P, Y)]
        _, out["ece_top_label"] = M.reliability(conf, correct)
        hp = [(r["probabilities"].get("high_risk"), int(labels.loc[r["case_id"], "high_risk_label"])) for r, _ in probs
              if isinstance((r.get("probabilities") or {}).get("high_risk"), (int, float))]
        if hp:
            p_, y_ = zip(*hp)
            out["brier_high_risk"] = M.brier_binary(p_, y_)
            out["log_loss_high_risk"] = M.log_loss_binary(p_, y_)
            out["brier_high_risk_base_rate"] = M.base_rate_brier_binary(base_rates["risk_train"], y_)
            rows, out["ece_high_risk"] = M.reliability(p_, y_)
            out["reliability_high_risk"] = rows
    lat = M.latency_stats([r.get("latency_ms") for r in primary if not r.get("cached")])
    out["latency_ms_median"], out["latency_ms_p95"] = lat["median"], lat["p95"]
    out["cost_per_assessment"] = M.cost_per_assessment(primary)
    fid = [r for r in ok if r.get("fidelity_ok") is not None]
    if fid:
        out["fidelity_error_rate"] = float(np.mean([not r["fidelity_ok"] for r in fid]))
    cid = [r for r in ok if r.get("claim_ids_valid") is not None]
    if cid:
        out["invalid_claim_id_rate"] = float(np.mean([not r["claim_ids_valid"] for r in cid]))
    # non-determinism across repeats
    by = defaultdict(list)
    for r in records:
        if not r.get("error") and not r.get("invalid") and r.get("prediction"):
            by[r["case_id"]].append(r)
    multi = {k: v for k, v in by.items() if len(v) > 1}
    if multi:
        out["nondeterminism"] = {
            "cases_with_repeats": len(multi),
            "direction_disagreement_rate": float(np.mean([len({x["prediction"]["direction"] for x in v}) > 1 for v in multi.values()])),
            "risk_flag_disagreement_rate": float(np.mean([len({bool(x["prediction"]["high_risk"]) for x in v}) > 1 for v in multi.values()])),
        }
    return out


def paired(records_a, records_b, labels, cfg, key="direction"):
    ra = {r["case_id"]: r for r in records_a if r.get("repeat", 0) == 0 and not r.get("error") and not r.get("invalid") and r.get("prediction")}
    rb = {r["case_id"]: r for r in records_b if r.get("repeat", 0) == 0 and not r.get("error") and not r.get("invalid") and r.get("prediction")}
    ids = sorted(set(ra) & set(rb) & set(labels.index))
    if len(ids) < 10:
        return {"n": len(ids), "note": "too few matched cases"}
    y = np.array([labels.loc[i, "direction_label"] for i in ids])
    pa = np.array([ra[i]["prediction"]["direction"] for i in ids])
    pb = np.array([rb[i]["prediction"]["direction"] for i in ids])
    b = cfg["bootstrap"]
    res = {"matched_cases": len(ids), "label": M.label_preliminary(len(ids), b["preliminaryBelowN"]),
           "accuracy": M.paired_bootstrap(M.accuracy, y, pa, pb, b["resamples"], b["seed"]),
           "macro_f1": M.paired_bootstrap(M.macro_f1, y, pa, pb, b["resamples"], b["seed"])}
    return res


def base_rates_from_dev():
    p = RESULTS / "labels_dev.csv"
    if not p.exists():
        raise SystemExit("labels_dev.csv missing: run make_labels.py --split dev first (base rates are dev-only).")
    d = pd.read_csv(p)
    return {"direction_train": d["direction_label"].tolist(), "risk_train": d["high_risk_label"].tolist()}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", required=True)
    ap.add_argument("--systems", nargs="+", required=True)
    args = ap.parse_args(argv)
    cfg = load_config()
    labels = load_labels(args.split)
    base = base_rates_from_dev()
    runs = {s: read_runs(args.split, s) for s in args.systems}
    runs = {s: r for s, r in runs.items() if r}
    out = {"split": args.split, "preliminary": True, "systems": {}, "paired": {}, "notes": []}
    # LLM systems are scored on the frozen stratified subsample only (stray out-of-sample records are ignored).
    subs = sorted((RESULTS / "subsamples").glob(f"{args.split}_*.json"))
    if len(subs) == 1:
        keep = set(json.loads(subs[0].read_text(encoding="utf-8"))["case_ids"])
        for s in list(runs):
            if s not in ("S0", "S0m"):
                dropped = sum(1 for r in runs[s] if r["case_id"] not in keep)
                runs[s] = [r for r in runs[s] if r["case_id"] in keep]
                if dropped:
                    out["notes"].append(f"{s}: {dropped} record(s) outside the frozen subsample {subs[0].name} excluded from scoring.")
    allrecs = [r for rs in runs.values() for r in rs]
    order = check_label_order(args.split, allrecs)
    if order:
        out["labelOrdering"] = order
        if order["recordsCreatedAfterLabels"]:
            out["notes"].append("WARNING: some run records were created after the test labels were computed.")
    for s, rs in runs.items():
        out["systems"][s] = system_table(rs, labels, base)
    missing = [s for s in args.systems if s not in runs]
    if missing:
        out["notes"].append(f"Not run for this split (no run records): {', '.join(missing)}")
    pairs = [("S0", "S1"), ("S0", "S3q"), ("S1", "S3q"), ("S3q", "S4-B"), ("S3q", "S4-C"),
             # forward test only (docs/PROTOCOL_AMENDMENT.md)
             ("S1", "S2"), ("S2", "S3-nf"), ("S3-nf", "S3"), ("S3", "S4-A"), ("S3", "S4-B-fwd"), ("S3", "S4-C-fwd")]
    for a, b in pairs:
        if a in runs and b in runs:
            out["paired"][f"{a}->{b}"] = paired(runs[a], runs[b], labels, cfg)
    # matched-subsample S0 reference for LLM systems
    llm_ids = {r["case_id"] for s, rs in runs.items() if s not in ("S0", "S0m") for r in rs}
    if llm_ids and "S0" in runs:
        sub = [r for r in runs["S0"] if r["case_id"] in llm_ids]
        out["systems"]["S0 (matched subsample)"] = system_table(sub, labels, base)
    p = RESULTS / f"scores_{args.split}.json"
    p.write_text(json.dumps(out, indent=1, default=lambda o: None if (isinstance(o, float) and math.isnan(o)) else str(o)),
                 encoding="utf-8")
    for s, t in out["systems"].items():
        print(f"{s:24s} n={t.get('n_valid')}/{t.get('n_cases')} acc={t.get('accuracy', float('nan')):.3f} "
              f"f1={t.get('macro_f1', float('nan')):.3f} risk_f1={t.get('risk', {}).get('f1', float('nan')):.3f}")
    print("->", p)


if __name__ == "__main__":
    main()
