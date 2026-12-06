"""Run-record I/O shared by the Python systems (S0) and readers of the Node runner's output.
Schema (report Appendix B): experiment_id, ticker, decision_timestamp, system_id, prompt_version,
model_version, input_data_hash, prediction, probabilities, risk_flags, evidence_references,
latency_ms, estimated_cost, tokens, error (+ case_id, split, repeat, created_at)."""
import json
from datetime import datetime, timezone

from common import RESULTS

FIELDS = ["experiment_id", "case_id", "split", "ticker", "decision_timestamp", "system_id", "repeat",
          "prompt_version", "model_version", "input_data_hash", "prediction", "probabilities", "risk_flags",
          "evidence_references", "latency_ms", "estimated_cost", "tokens", "error", "created_at"]


def runs_path(split, system_id):
    return RESULTS / "runs" / split / f"{system_id}.jsonl"


def write_runs(split, system_id, records):
    p = runs_path(split, system_id)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r) + "\n")
    return p


def read_runs(split, system_id):
    p = runs_path(split, system_id)
    if not p.exists():
        return []
    latest = {}
    for x in p.read_text(encoding="utf-8").splitlines():
        if x.strip():
            r = json.loads(x)
            latest[(r["case_id"], r.get("repeat", 0))] = r      # a later record (e.g. a retried error) wins
    return list(latest.values())


def now():
    return datetime.now(timezone.utc).isoformat()
