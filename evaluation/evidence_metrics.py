"""Evidence-support metrics from results/evidence_annotation.csv (or evidence_judgments.jsonl).

Computes support rate / unsupported-claim rate / ambiguous rate / coverage per system, separately for the
AUTOMATED judge labels (a proxy) and for HUMAN labels (only rows where human_label is filled).
Also reports judge-vs-human agreement on the human-labelled subset.

    python evaluation/evidence_metrics.py
"""
import json

import pandas as pd

import metrics as M
from common import RESULTS

VALID = {"supported", "unsupported", "ambiguous"}


def load():
    csv = RESULTS / "evidence_annotation.csv"
    if csv.exists():
        return pd.read_csv(csv, keep_default_na=False)
    jl = RESULTS / "evidence_judgments.jsonl"
    if not jl.exists():
        raise SystemExit("No evidence judgments found. Run: node evaluation/evidence.js judge ...")
    df = pd.DataFrame([json.loads(x) for x in jl.read_text(encoding="utf-8").splitlines() if x.strip()])
    df["human_label"] = ""
    return df


def compute(df):
    out = {"judge_automated_proxy": {}, "human": {}, "agreement": None}
    cited = df["cited"].astype(str).str.lower().isin(["true", "1"])
    for system, g in df.groupby("system_id"):
        j = [{"label": r.judge_label, "cited": bool(c)} for r, c in zip(g.itertuples(), cited[g.index]) if r.judge_label in VALID]
        out["judge_automated_proxy"][system] = M.evidence_metrics(j)
        h = g[g["human_label"].isin(VALID)]
        if len(h):
            out["human"][system] = M.evidence_metrics([{"label": r.human_label, "cited": bool(cited[i])} for i, r in h.iterrows()])
    both = df[df["human_label"].isin(VALID) & df["judge_label"].isin(VALID)]
    if len(both):
        out["agreement"] = {"n": int(len(both)), "judge_human_agreement": float((both["human_label"] == both["judge_label"]).mean())}
    return out


if __name__ == "__main__":
    res = compute(load())
    (RESULTS / "evidence_metrics.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    print(json.dumps(res, indent=1))
