"""Frozen-protocol guard. The test period must not be touched unless results/FROZEN.json exists and
every recorded hash still matches. Node twin: evaluation/lib/frozen.js (same hashing rule)."""
import json
import subprocess
from datetime import datetime, timezone

from common import RESULTS, ROOT, load_config, sha256_file

FROZEN_PATH = RESULTS / "FROZEN.json"
THRESHOLD_FILES = ["results/thresholds.json", "results/label_thresholds.json"]
CASE_FILES = ["results/cases/dev.jsonl", "results/cases/val.jsonl", "results/cases/test.jsonl"]


class FrozenProtocolError(RuntimeError):
    pass


def _git_commit():
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True,
                              check=True).stdout.strip()
    except Exception:
        return None


def create():
    cfg = load_config()
    files = {}
    for rel in cfg["frozenFiles"] + THRESHOLD_FILES + CASE_FILES:
        p = ROOT / rel
        if not p.exists():
            raise FrozenProtocolError(f"Cannot freeze: {rel} is missing.")
        files[rel] = sha256_file(p)
    doc = {"protocolVersion": cfg["protocolVersion"], "frozenAt": datetime.now(timezone.utc).isoformat(),
           "gitCommitAtFreeze": _git_commit(), "splits": cfg["splits"], "files": files,
           "statement": "Thresholds, prompts, rules and test inputs were fixed before any test-period run."}
    FROZEN_PATH.write_text(json.dumps(doc, indent=1), encoding="utf-8")
    return doc


def verify():
    if not FROZEN_PATH.exists():
        raise FrozenProtocolError(
            "results/FROZEN.json is missing. Run `python evaluation/freeze.py create` after development "
            "on dev/val and before touching the test period.")
    doc = json.loads(FROZEN_PATH.read_text(encoding="utf-8"))
    bad = []
    for rel, digest in doc["files"].items():
        p = ROOT / rel
        if not p.exists():
            bad.append(f"{rel} (missing)")
        elif sha256_file(p) != digest:
            bad.append(f"{rel} (changed)")
    if bad:
        raise FrozenProtocolError("Frozen protocol violated; these files differ from FROZEN.json: " + ", ".join(bad))
    return doc


if __name__ == "__main__":
    import sys
    cmd = sys.argv[1] if len(sys.argv) > 1 else "verify"
    try:
        out = create() if cmd == "create" else verify()
        print(f"FROZEN.json {'created' if cmd == 'create' else 'verified'}: {len(out['files'])} files")
    except FrozenProtocolError as e:
        print("ERROR:", e)
        sys.exit(1)
