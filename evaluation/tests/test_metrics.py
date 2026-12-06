import math

import numpy as np
import pytest

import metrics as m

Y = ["Bullish", "Bearish", "Neutral", "Bullish", "Neutral", "Bearish"]
P = ["Bullish", "Neutral", "Neutral", "Bearish", "Neutral", "Bearish"]


def test_accuracy_and_confusion():
    assert m.accuracy(Y, P) == pytest.approx(4 / 6)
    cm = m.confusion_matrix(Y, P)            # rows true (Bear, Neut, Bull), cols pred
    assert cm.tolist() == [[1, 1, 0], [0, 2, 0], [1, 0, 1]]
    assert cm.sum() == 6


def test_prf_and_macro_f1_hand_computed():
    pc = m.per_class(Y, P)
    assert pc["Bullish"]["precision"] == pytest.approx(1.0)
    assert pc["Bullish"]["recall"] == pytest.approx(0.5)
    assert pc["Neutral"]["precision"] == pytest.approx(2 / 3)
    assert pc["Neutral"]["recall"] == pytest.approx(1.0)
    f = [pc[c]["f1"] for c in m.CLASSES]
    assert f == pytest.approx([0.5, 0.8, 2 / 3])
    assert m.macro_f1(Y, P) == pytest.approx(np.mean(f))


def test_perfect_and_empty_cases():
    assert m.macro_f1(Y, Y) == 1.0
    assert m.prf(["a"], ["b"], "a")["f1"] == 0.0
    assert math.isnan(m.accuracy([], []))


def test_binary_prf():
    r = m.binary_prf([1, 1, 0, 0, 1], [1, 0, 0, 1, 1])
    assert (r["precision"], r["recall"]) == (pytest.approx(2 / 3), pytest.approx(2 / 3))
    assert m.binary_prf([0, 0], [0, 0])["precision"] == 0.0


def test_volatility_mae_ignores_nan():
    assert m.volatility_mae([0.2, 0.4, np.nan], [0.1, 0.5, 0.3]) == pytest.approx(0.1)


def test_brier_multiclass_known_values():
    probs = [[0, 0, 1], [0, 1, 0]]
    assert m.brier_multiclass(probs, ["Bullish", "Neutral"]) == 0.0
    assert m.brier_multiclass([[1 / 3] * 3], ["Bullish"]) == pytest.approx(2 / 3)       # (2/3)^2 + 2*(1/3)^2
    assert m.brier_multiclass([[1, 0, 0]], ["Bullish"]) == pytest.approx(2.0)           # worst case


def test_log_loss_known_values():
    assert m.log_loss_multiclass([[0.25, 0.25, 0.5]], ["Bullish"]) == pytest.approx(-math.log(0.5))
    assert m.log_loss_multiclass([[0, 0, 1]], ["Bearish"]) > 30                           # clipped, finite
    assert m.log_loss_binary([0.8, 0.2], [1, 0]) == pytest.approx(-math.log(0.8))


def test_brier_binary_and_base_rate():
    assert m.brier_binary([0.9, 0.1], [1, 0]) == pytest.approx(0.01)
    assert m.base_rate_brier_binary([1, 0, 0, 0], [1, 0]) == pytest.approx(((0.25 - 1) ** 2 + 0.25 ** 2) / 2)
    mc = m.base_rate_brier_multiclass(["Bullish", "Bullish", "Neutral", "Bearish"], ["Bullish"])
    assert mc == pytest.approx((0.25 - 0) ** 2 + (0.25 - 0) ** 2 + (0.5 - 1) ** 2)


def test_reliability_and_ece():
    # perfectly calibrated: predicted 0.8 and 80% positives
    p = [0.8] * 10
    y = [1] * 8 + [0] * 2
    rows, ece = m.reliability(p, y, bins=10)
    assert ece == pytest.approx(0.0, abs=1e-12)
    assert sum(r["n"] for r in rows) == 10
    _, ece_bad = m.reliability([0.9] * 10, [1] * 5 + [0] * 5, bins=10)
    assert ece_bad == pytest.approx(0.4)
    assert m.reliability([1.0, 0.0], [1, 0])[1] == 0.0          # edge values land in end bins


def test_latency_and_failure_and_cost():
    s = m.latency_stats([100, 200, 300, 400, 1000])
    assert s["median"] == 300 and s["p95"] == pytest.approx(880)
    recs = [{"error": None}, {"error": "boom"}, {"error": None, "invalid": True}, {"error": None}]
    f = m.failure_rates(recs)
    assert (f["failure_rate"], f["invalid_rate"]) == (0.25, 0.25)
    assert m.cost_per_assessment([{"estimated_cost": 0.002}, {"estimated_cost": 0.004}, {"estimated_cost": None}]) == pytest.approx(0.003)
    assert m.cost_per_assessment([{"estimated_cost": None}]) is None


def test_evidence_metrics():
    j = [{"label": "supported", "cited": True}, {"label": "supported", "cited": True},
         {"label": "unsupported", "cited": False}, {"label": "ambiguous", "cited": True}]
    e = m.evidence_metrics(j)
    assert (e["support_rate"], e["unsupported_rate"], e["ambiguous_rate"], e["coverage"]) == (0.5, 0.25, 0.25, 0.75)
    assert m.evidence_metrics([])["n"] == 0


def test_paired_bootstrap_is_seeded_and_detects_clear_difference():
    rng = np.random.default_rng(0)
    y = rng.integers(0, 2, 300)
    good = y.copy()
    bad = 1 - y
    r1 = m.paired_bootstrap(m.accuracy, y, bad, good, n_resamples=300, seed=1)
    r2 = m.paired_bootstrap(m.accuracy, y, bad, good, n_resamples=300, seed=1)
    assert r1 == r2
    assert r1["delta"] == pytest.approx(1.0) and r1["ci_low"] > 0.9


def test_paired_bootstrap_identical_systems_ci_contains_zero():
    y = np.array([0, 1] * 50)
    r = m.paired_bootstrap(m.accuracy, y, y, y, n_resamples=200, seed=2)
    assert r["delta"] == 0 and r["ci_low"] == 0 == r["ci_high"]


def test_preliminary_label():
    assert m.label_preliminary(50).startswith("preliminary")
    assert "no significance claim" in m.label_preliminary(5000)


def test_bootstrap_ci_brackets_value():
    y = np.array([1, 0, 1, 1, 0, 1, 0, 0, 1, 1] * 10)
    p = y.copy(); p[:20] = 1 - p[:20]
    r = m.bootstrap_ci(m.accuracy, y, p, n_resamples=300, seed=3)
    assert r["ci_low"] <= r["value"] <= r["ci_high"]
