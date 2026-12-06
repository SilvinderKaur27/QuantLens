"""Shared paths, config loading, hashing and price access for the evaluation code."""
import hashlib
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "evaluation"
RESULTS = ROOT / "results"
CONFIG_PATH = EVAL / "config.json"


def load_config(path=CONFIG_PATH):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def sha256_file(path):
    """SHA-256 of a text file with CRLF normalised to LF, so Windows/Unix checkouts agree.
    The Node implementation (evaluation/lib/frozen.js) uses the identical rule."""
    data = Path(path).read_bytes().replace(b"\r\n", b"\n")
    return hashlib.sha256(data).hexdigest()


def sha256_json(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()


def price_path(cfg, ticker):
    u = cfg["universe"]
    name = u["filePattern"].format(ticker_=ticker.replace(".", "_") + "_")
    return ROOT / u["dataDir"] / name


def load_prices(cfg, ticker):
    p = price_path(cfg, ticker)
    if not p.exists():
        raise FileNotFoundError(
            f"{p} not found. Run `python analytics/download_historical.py` (needs internet) to create it.")
    df = pd.read_csv(p, index_col="Date", parse_dates=True)
    df.index = pd.DatetimeIndex(df.index).normalize()
    return df.sort_index()


def trading_calendar(cfg):
    return load_prices(cfg, cfg["universe"]["benchmark"]).index


def decision_dates(cfg, calendar=None):
    """Return {split: [Timestamp,...]}: every Nth benchmark session, label window inside the split,
    skipping the first purgeGapSessions sessions of val and test."""
    cal = calendar if calendar is not None else trading_calendar(cfg)
    every = cfg["calendar"]["decisionEverySessions"]
    h = cfg["calendar"]["horizonSessions"]
    gap = cfg["splits"]["purgeGapSessions"]
    out = {}
    for name in ("dev", "val", "test"):
        s, e = pd.Timestamp(cfg["splits"][name]["start"]), pd.Timestamp(cfg["splits"][name]["end"])
        idx = [i for i, d in enumerate(cal) if s <= d <= e]
        if not idx:
            out[name] = []
            continue
        first = idx[0] + (0 if name == "dev" else gap)
        last_ok = idx[-1] - h                 # t+h must still be inside the split
        out[name] = [cal[i] for i in range(first, last_ok + 1, every)]
    return out
