"""S0 (outlook-rule) and S0m (legacy momentum rule) baselines. No LLM, no fitted parameters except the
dev-period hv20 threshold. Uses cases only (never labels).

    python evaluation/s0.py --split dev|val|test
"""
import argparse
import json

from common import RESULTS, load_config
from frozen import FrozenProtocolError, verify
from make_labels import read_cases
from runrecords import now, write_runs

OUTLOOK_TO_DIRECTION = {"Bullish": "Bullish", "Bearish": "Bearish", "Neutral": "Neutral"}


def predict_s0(case, thresholds):
    ind = case["bundle"]["outlook"]["indicators"]
    outlook = case["bundle"]["outlook"]["outlook"]
    hv, thr = ind.get("hv20"), thresholds.get(case["ticker"])
    return {
        "direction": OUTLOOK_TO_DIRECTION[outlook["label"]],
        "high_risk": bool(hv is not None and thr is not None and hv > thr),
        "predicted_volatility_5d": hv,
        "alignment_score": outlook["score"],
    }


def predict_s0m(case, thresholds, up=0.01, down=-0.01):
    ind = case["bundle"]["outlook"]["indicators"]
    m = ind["momentum"]["roc5"]
    hv, thr = ind.get("hv20"), thresholds.get(case["ticker"])
    return {"direction": "Bullish" if m > up else "Bearish" if m < down else "Neutral",
            "high_risk": bool(hv is not None and thr is not None and hv > thr),
            "predicted_volatility_5d": hv, "momentum_5d": m}


def record(case, system_id, pred):
    return {"experiment_id": f"{system_id}-{case['split']}", "case_id": case["case_id"], "split": case["split"],
            "ticker": case["ticker"], "decision_timestamp": case["decision_timestamp"], "system_id": system_id,
            "repeat": 0, "prompt_version": None, "model_version": "rule-based",
            "input_data_hash": case["input_data_hash"], "prediction": pred, "probabilities": None,
            "risk_flags": ["high_risk"] if pred["high_risk"] else [], "evidence_references": [],
            "latency_ms": 0, "estimated_cost": 0, "tokens": None, "error": None, "created_at": now()}


def run(split):
    if split == "test":
        try:
            verify()
        except FrozenProtocolError as e:
            raise SystemExit(f"REFUSED: {e}")
    thr = json.loads((RESULTS / "thresholds.json").read_text(encoding="utf-8"))["hv20Threshold"]
    cases = read_cases(split)
    for sid, fn in (("S0", predict_s0), ("S0m", predict_s0m)):
        recs = [record(c, sid, fn(c, thr)) for c in cases]
        p = write_runs(split, sid, recs)
        print(f"{sid} {split}: {len(recs)} predictions -> {p}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", required=True, choices=["dev", "val", "test"])
    run(ap.parse_args().split)
