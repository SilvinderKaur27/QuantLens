"""Protocol guards: decision dates / purge, labels, threshold fitting, frozen-file guard, leakage."""
import copy
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

import common
import frozen
import labels as L
import make_cases
import make_labels
import s0

ANALYTICS_FIX = Path(__file__).resolve().parents[2] / "analytics" / "tests" / "fixtures"


def calendar(start="2021-06-01", end="2026-01-31"):
    return pd.bdate_range(start, end)


CFG = common.load_config()


def test_decision_dates_spacing_purge_and_window_inside_split():
    cal = calendar()
    d = common.decision_dates(CFG, cal)
    pos = {t: i for i, t in enumerate(cal)}
    for name, dates in d.items():
        assert dates, name
        idx = [pos[t] for t in dates]
        assert all(b - a == 5 for a, b in zip(idx, idx[1:])), "every 5 sessions"
        end = pd.Timestamp(CFG["splits"][name]["end"])
        last_session_in_split = max(t for t in cal if t <= end)
        assert pos[last_session_in_split] - idx[-1] >= 5, "label window ends inside the split"
    # purge gap: first val/test decision is >= 5 sessions after the split starts
    for name in ("val", "test"):
        start = pd.Timestamp(CFG["splits"][name]["start"])
        first_in_split = min(t for t in cal if t >= start)
        assert pos[d[name][0]] - pos[first_in_split] >= 5
    # no label window of one split reaches decision dates of the next
    assert pos[d["dev"][-1]] + 5 < pos[d["val"][0]] and pos[d["val"][-1]] + 5 < pos[d["test"][0]]


def test_forward_return_and_direction_boundaries():
    close = pd.Series([100, 101, 102, 103, 104, 101.0, 90.0], index=pd.bdate_range("2025-01-01", periods=7))
    t = close.index[0]
    assert L.forward_return(close, t, 5) == pytest.approx(0.01)
    assert L.direction_label(0.01) == "Neutral"          # exactly +1% is not > +1%
    assert L.direction_label(0.0100001) == "Bullish"
    assert L.direction_label(-0.01) == "Neutral" and L.direction_label(-0.0100001) == "Bearish"
    assert L.forward_return(close, close.index[3], 5) is None   # window past the data end
    assert L.direction_label(None) is None


def test_realized_vol_uses_only_future_returns():
    close = pd.Series([100, 100, 110, 99, 108.9, 98.01, 107.8], index=pd.bdate_range("2025-01-01", periods=7))
    rets = close.pct_change().dropna().iloc[1:6]               # returns after t=index 1.. wait: after t = index[0]? use index[0]
    t = close.index[0]
    expected = close.iloc[0:6].pct_change().dropna().std(ddof=1) * np.sqrt(252)
    assert L.realized_vol(close, t, 5) == pytest.approx(expected)


def test_threshold_fit_uses_given_values_only():
    thr = L.fit_thresholds({"A": [1, 2, 3, 4, 5], "B": [10, 10, 10]}, 75)
    assert thr == {"A": 4.0, "B": 10.0}


# ---------------- frozen guard ----------------

@pytest.fixture
def frozen_env(tmp_path, monkeypatch):
    root = tmp_path
    (root / "results" / "cases").mkdir(parents=True)
    (root / "evaluation").mkdir()
    files = ["evaluation/config.json", "evaluation/s0.py"]
    for rel in files + frozen.THRESHOLD_FILES + frozen.CASE_FILES:
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(f"content of {rel}\n", encoding="utf-8")
    cfg = {"protocolVersion": "t", "splits": {}, "frozenFiles": files}
    monkeypatch.setattr(frozen, "ROOT", root)
    monkeypatch.setattr(frozen, "FROZEN_PATH", root / "results" / "FROZEN.json")
    monkeypatch.setattr(frozen, "load_config", lambda: cfg)
    return root


def test_verify_refuses_when_frozen_file_missing(frozen_env):
    with pytest.raises(frozen.FrozenProtocolError, match="FROZEN.json is missing"):
        frozen.verify()


def test_create_then_verify_ok_and_detects_changes(frozen_env):
    frozen.create()
    assert frozen.verify()["files"]
    (frozen_env / "evaluation" / "s0.py").write_text("tampered\n", encoding="utf-8")
    with pytest.raises(frozen.FrozenProtocolError, match="s0.py \\(changed\\)"):
        frozen.verify()


def test_crlf_and_lf_hash_identically(tmp_path):
    a, b = tmp_path / "a.txt", tmp_path / "b.txt"
    a.write_bytes(b"x\r\ny\r\n")
    b.write_bytes(b"x\ny\n")
    assert common.sha256_file(a) == common.sha256_file(b)


def test_create_fails_if_a_required_file_is_missing(frozen_env):
    (frozen_env / "results" / "thresholds.json").unlink()
    with pytest.raises(frozen.FrozenProtocolError, match="thresholds.json"):
        frozen.create()


def test_test_split_commands_refuse_without_frozen_file(frozen_env, monkeypatch):
    with pytest.raises(SystemExit, match="REFUSED"):
        make_labels.main(["--split", "test"])
    monkeypatch.setattr(s0, "verify", frozen.verify)
    with pytest.raises(SystemExit, match="REFUSED"):
        s0.run("test")


# ---------------- leakage ----------------

def _fixture_frames():
    r = pd.read_csv(ANALYTICS_FIX / "reliance_2025.csv", index_col="Date", parse_dates=True)
    n = pd.read_csv(ANALYTICS_FIX / "nsei_2025.csv", index_col="Date", parse_dates=True)
    return {"RELIANCE.NS": r, "^NSEI": n}


def _bundle(frames, date):
    import data
    import app as flask_app
    make_cases.install_csv_backend(CFG, frames)
    data.clear_cache()
    return make_cases.build_bundle(flask_app.app.test_client(), "RELIANCE.NS", date, CFG)


def test_bundle_is_independent_of_future_prices():
    frames = _fixture_frames()
    date = "2025-06-13"
    clean = _bundle(frames, date)
    corrupted = copy.deepcopy(frames)
    for df in corrupted.values():
        future = df.index > pd.Timestamp(date)
        df.loc[future, ["Open", "High", "Low", "Close"]] *= 7.0
        df.loc[future, "Volume"] *= 50
    assert _bundle(corrupted, date) == clean
    assert clean["outlook"]["lastBarDate"] <= date


def test_bundle_changes_when_past_data_changes():
    frames = _fixture_frames()
    date = "2025-06-13"
    base = _bundle(frames, date)
    altered = copy.deepcopy(frames)
    altered["RELIANCE.NS"].loc[altered["RELIANCE.NS"].index <= pd.Timestamp(date), "Close"] *= 1.05
    assert _bundle(altered, date) != base


def test_s0_predictions_follow_the_outlook_rule_and_threshold():
    case = {"ticker": "RELIANCE.NS", "split": "val", "case_id": "x", "decision_timestamp": "t", "input_data_hash": "h",
            "bundle": {"outlook": {"outlook": {"label": "Bullish", "score": 67},
                                   "indicators": {"hv20": 0.30, "momentum": {"roc5": -0.02}}}}}
    p = s0.predict_s0(case, {"RELIANCE.NS": 0.25})
    assert p["direction"] == "Bullish" and p["high_risk"] is True
    assert s0.predict_s0(case, {"RELIANCE.NS": 0.35})["high_risk"] is False
    assert s0.predict_s0m(case, {"RELIANCE.NS": 0.25})["direction"] == "Bearish"
    rec = s0.record(case, "S0", p)
    assert rec["system_id"] == "S0" and rec["probabilities"] is None and rec["risk_flags"] == ["high_risk"]


# ---------------- calibration ----------------
import calibration as cal


def test_calibration_fit_and_apply_toy():
    dev = pd.DataFrame({"score": [67] * 10 + [100] * 10, "hit": [1] * 3 + [0] * 7 + [1] * 8 + [0] * 2})
    m = cal.fit(dev)
    assert m["bins"][67]["p"] == pytest.approx(4 / 12) and m["bins"][100]["p"] == pytest.approx(9 / 12)
    assert m["base_rate"] == pytest.approx(11 / 20)
    p = cal.apply(m, [67, 100, 33])
    assert p[2] == m["base_rate"]                       # unseen score falls back to the base rate


def test_calibration_beats_base_only_when_signal_exists():
    rng = np.random.default_rng(0)
    # informative: higher score -> higher hit rate in both dev and eval
    def make(n, informative=True):
        s = rng.choice([67, 100], n)
        hit = (rng.random(n) < (np.where(s == 100, 0.8, 0.3) if informative else 0.5)).astype(int)
        return pd.DataFrame({"score": s, "hit": hit})
    m = cal.fit(make(2000))
    assert cal.evaluate(m, make(2000))["beats_base_rate"] is True
    m2 = cal.fit(make(2000, informative=False))
    assert cal.evaluate(m2, make(2000, informative=False))["beats_base_rate"] is False


# ---------------- evidence metrics + forward scoring ----------------
import evidence_metrics as em
import forward_score as fs


def test_evidence_metrics_use_human_labels_when_present_and_report_agreement():
    df = pd.DataFrame({
        "system_id": ["S1", "S1", "S3q", "S3q"], "cited": ["False", "False", "True", "True"],
        "judge_label": ["supported", "unsupported", "supported", "supported"],
        "human_label": ["supported", "supported", "", "unsupported"]})
    r = em.compute(df)
    assert r["judge_automated_proxy"]["S1"]["support_rate"] == 0.5
    assert r["judge_automated_proxy"]["S3q"]["coverage"] == 1.0
    assert r["human"]["S3q"]["n"] == 1 and r["human"]["S3q"]["unsupported_rate"] == 1.0
    assert r["agreement"] == {"n": 3, "judge_human_agreement": pytest.approx(1 / 3)}


def test_forward_scoring_only_when_five_sessions_have_passed():
    idx = pd.bdate_range("2026-01-01", periods=12)
    close = pd.Series(np.linspace(100, 112, 12), index=idx)
    entries = [{"case_id": "A|early", "ticker": "A", "decision_date": str(idx[2].date()), "decision_timestamp": "x", "input_data_hash": "h",
                "runs": [{"system_id": "S0", "prediction": {"direction": "Bullish", "high_risk": False}}]},
               {"case_id": "A|late", "ticker": "A", "decision_date": str(idx[9].date()), "decision_timestamp": "y", "input_data_hash": "h2", "runs": []}]
    labels, runs, pending = fs.score_entries(entries, lambda t: close, {"A": 0.5}, CFG)
    assert list(labels["case_id"]) == ["A|early"] and pending == ["A|late"]
    assert labels.iloc[0]["fwd_return_5d"] == pytest.approx(close.iloc[7] / close.iloc[2] - 1)
    assert runs["S0"][0]["split"] == "forward"
