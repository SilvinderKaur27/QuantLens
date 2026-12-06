"""Markdown tables for the report from results/scores_<split>.json (real outputs only).

    python evaluation/make_tables.py [--split test]
Writes results/table_10_1_main.md and results/table_10_2_ablation.md. Systems with no run records are listed
as 'not run' with the reason; nothing is filled in by hand.
"""
import argparse
import json

from common import RESULTS

REASONS = {
    "S2": "forward test only (no point-in-time historical news)",
    "S3": "forward test only (needs fundamentals and news)",
    "S4-A": "forward test only (needs news to ablate)",
}
MAIN = ["S0", "S0m", "S1", "S3q"]
ABL = ["S3q", "S4-B", "S4-C"]


def f(x, nd=3):
    return "n/a" if x is None else f"{x:.{nd}f}"


def row(name, t):
    if not t or not t.get("n_valid"):
        return f"| {name} | not run | | | | | | | | | |"
    r = t.get("risk", {})
    return (f"| {name} | {t['n_valid']}/{t['n_cases']} | {f(t.get('accuracy'))} | {f(t.get('macro_f1'))} | "
            f"{f(r.get('precision'))}/{f(r.get('recall'))}/{f(r.get('f1'))} | {f(t.get('volatility_mae'), 4)} | "
            f"{f(t.get('brier_direction'))} | {f(t.get('log_loss_direction'))} | {f(t.get('ece_high_risk'))} | "
            f"{f(t.get('latency_ms_median'), 0)}/{f(t.get('latency_ms_p95'), 0)} | "
            f"{f(t.get('failure_rate'), 3)}/{f(t.get('invalid_rate'), 3)} |")


HEAD = ("| System | n valid/cases | Accuracy | Macro-F1 | Risk P/R/F1 | Vol MAE | Brier (dir) | Log loss (dir) | ECE (risk) | "
        "Latency p50/p95 ms | Fail/invalid |\n|---|---|---|---|---|---|---|---|---|---|---|")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="test")
    a = ap.parse_args(argv)
    p = RESULTS / f"scores_{a.split}.json"
    if not p.exists():
        raise SystemExit(f"{p.name} missing: run score.py --split {a.split} first.")
    sc = json.loads(p.read_text(encoding="utf-8"))
    S = sc["systems"]
    lines = [f"**Table 10.1 - Main comparison, {a.split} split (PRELIMINARY).** Brier/log loss only for systems that emit probabilities. "
             f"LLM systems are scored on a fixed stratified subsample; the matched-subsample S0 row is the like-for-like reference.", "", HEAD]
    for s in MAIN + (["S0 (matched subsample)"] if "S0 (matched subsample)" in S else []):
        lines.append(row(s, S.get(s)))
    for s, why in REASONS.items():
        lines.append(f"| {s} | not run: {why} | | | | | | | | | |")
    lines += ["", "No claim of statistical significance or predictive skill is made. Cases overlap in time and across tickers, "
              "and the test period is a single year."]
    (RESULTS / "table_10_1_main.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    ab = [f"**Table 10.2 - Ablation (S3q is the reference; {a.split} split, PRELIMINARY).**", "", HEAD]
    for s in ABL:
        ab.append(row(s, S.get(s)))
    ab += ["", "Paired differences (accuracy, macro-F1) with seeded bootstrap 95% intervals:", "",
           "| Comparison | Matched cases | dAccuracy [CI] | dMacro-F1 [CI] | Label |", "|---|---|---|---|---|"]
    for k, v in sc.get("paired", {}).items():
        if "accuracy" not in v:
            ab.append(f"| {k} | {v.get('n')} | too few | | |")
            continue
        ab.append(f"| {k} | {v['matched_cases']} | {v['accuracy']['delta']:+.3f} [{v['accuracy']['ci_low']:+.3f}, {v['accuracy']['ci_high']:+.3f}] | "
                  f"{v['macro_f1']['delta']:+.3f} [{v['macro_f1']['ci_low']:+.3f}, {v['macro_f1']['ci_high']:+.3f}] | {v['label']} |")
    for s, why in REASONS.items():
        ab.append(f"\n{s}: not run - {why}.")
    (RESULTS / "table_10_2_ablation.md").write_text("\n".join(ab) + "\n", encoding="utf-8")
    print("wrote table_10_1_main.md, table_10_2_ablation.md")


if __name__ == "__main__":
    main()
