"""Evaluation metrics (pure numpy; unit-tested on toy data in tests/test_metrics.py)."""
import math

import numpy as np

CLASSES = ["Bearish", "Neutral", "Bullish"]


def _arr(x):
    return np.asarray(x)


def accuracy(y_true, y_pred):
    y_true, y_pred = _arr(y_true), _arr(y_pred)
    return float((y_true == y_pred).mean()) if len(y_true) else float("nan")


def confusion_matrix(y_true, y_pred, labels=CLASSES):
    idx = {l: i for i, l in enumerate(labels)}
    m = np.zeros((len(labels), len(labels)), dtype=int)
    for t, p in zip(y_true, y_pred):
        if t in idx and p in idx:
            m[idx[t], idx[p]] += 1
    return m


def prf(y_true, y_pred, positive):
    y_true, y_pred = _arr(y_true), _arr(y_pred)
    tp = int(((y_pred == positive) & (y_true == positive)).sum())
    fp = int(((y_pred == positive) & (y_true != positive)).sum())
    fn = int(((y_pred != positive) & (y_true == positive)).sum())
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f = 2 * p * r / (p + r) if p + r else 0.0
    return {"precision": p, "recall": r, "f1": f, "support": tp + fn}


def macro_f1(y_true, y_pred, labels=CLASSES):
    return float(np.mean([prf(y_true, y_pred, l)["f1"] for l in labels]))


def per_class(y_true, y_pred, labels=CLASSES):
    return {l: prf(y_true, y_pred, l) for l in labels}


def binary_prf(y_true, y_pred):
    return prf(_arr(y_true).astype(int), _arr(y_pred).astype(int), 1)


def volatility_mae(true_vol, pred_vol):
    t, p = _arr(true_vol, ).astype(float), _arr(pred_vol).astype(float)
    mask = ~(np.isnan(t) | np.isnan(p))
    return float(np.abs(t[mask] - p[mask]).mean()) if mask.any() else float("nan")


def brier_multiclass(probs, y_true, labels=CLASSES):
    """Mean over cases of sum_k (p_k - 1[y=k])^2 (range 0..2)."""
    P = _arr(probs, ).astype(float)
    Y = np.array([[1.0 if y == l else 0.0 for l in labels] for y in y_true])
    return float(((P - Y) ** 2).sum(axis=1).mean())


def log_loss_multiclass(probs, y_true, labels=CLASSES, eps=1e-15):
    P = np.clip(_arr(probs).astype(float), eps, 1.0)
    P = P / P.sum(axis=1, keepdims=True)
    idx = np.array([labels.index(y) for y in y_true])
    return float(-np.log(P[np.arange(len(idx)), idx]).mean())


def brier_binary(p, y):
    p, y = _arr(p).astype(float), _arr(y).astype(float)
    return float(((p - y) ** 2).mean())


def log_loss_binary(p, y, eps=1e-15):
    p = np.clip(_arr(p).astype(float), eps, 1 - eps)
    y = _arr(y).astype(float)
    return float(-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean())


def base_rate_brier_binary(y_train, y_eval):
    """Brier of the constant predictor equal to the training base rate."""
    base = float(np.mean(y_train))
    return brier_binary(np.full(len(y_eval), base), y_eval)


def base_rate_brier_multiclass(y_train, y_eval, labels=CLASSES):
    base = np.array([np.mean([y == l for y in y_train]) for l in labels])
    return brier_multiclass(np.tile(base, (len(y_eval), 1)), y_eval, labels)


def reliability(p, y, bins=10):
    """Equal-width bins. Returns list of {lo, hi, n, mean_pred, frac_pos} and ECE."""
    p, y = _arr(p).astype(float), _arr(y).astype(float)
    edges = np.linspace(0, 1, bins + 1)
    rows, ece = [], 0.0
    for i in range(bins):
        lo, hi = edges[i], edges[i + 1]
        m = (p >= lo) & (p < hi) if i < bins - 1 else (p >= lo) & (p <= hi)
        n = int(m.sum())
        if n == 0:
            rows.append({"lo": lo, "hi": hi, "n": 0, "mean_pred": None, "frac_pos": None})
            continue
        mp, fp = float(p[m].mean()), float(y[m].mean())
        ece += n / len(p) * abs(mp - fp)
        rows.append({"lo": lo, "hi": hi, "n": n, "mean_pred": mp, "frac_pos": fp})
    return rows, float(ece)


def latency_stats(latencies_ms):
    a = _arr([x for x in latencies_ms if x is not None and not math.isnan(x)], ).astype(float)
    if not len(a):
        return {"median": None, "p95": None}
    return {"median": float(np.median(a)), "p95": float(np.percentile(a, 95))}


def failure_rates(records):
    """failure = call errored; invalid = produced output failing schema/probability validation."""
    n = len(records)
    if not n:
        return {"n": 0, "failure_rate": None, "invalid_rate": None}
    fail = sum(1 for r in records if r.get("error"))
    invalid = sum(1 for r in records if not r.get("error") and r.get("invalid"))
    return {"n": n, "failure_rate": fail / n, "invalid_rate": invalid / n}


def cost_per_assessment(records):
    c = [r["estimated_cost"] for r in records if r.get("estimated_cost") is not None]
    return float(np.mean(c)) if c else None


def evidence_metrics(judged):
    """judged: list of {label: supported|unsupported|ambiguous, cited: bool}."""
    n = len(judged)
    if not n:
        return {"n": 0, "support_rate": None, "unsupported_rate": None, "ambiguous_rate": None, "coverage": None}
    c = lambda k: sum(1 for j in judged if j["label"] == k)
    return {"n": n, "support_rate": c("supported") / n, "unsupported_rate": c("unsupported") / n,
            "ambiguous_rate": c("ambiguous") / n, "coverage": sum(1 for j in judged if j.get("cited")) / n}


def paired_bootstrap(metric_fn, y, pred_a, pred_b, n_resamples=2000, seed=7, ci=0.95):
    """Paired bootstrap over cases of metric(B) - metric(A). Seeded. Returns delta, CI, n.
    Cases are resampled independently; real cases are serially/cross-sectionally correlated, so the CI
    is optimistic. Output is always labelled 'preliminary' unless n is large (see label_preliminary)."""
    y, pa, pb = _arr(y), _arr(pred_a), _arr(pred_b)
    n = len(y)
    rng = np.random.default_rng(seed)
    deltas = np.empty(n_resamples)
    for i in range(n_resamples):
        ix = rng.integers(0, n, n)
        deltas[i] = metric_fn(y[ix], pb[ix]) - metric_fn(y[ix], pa[ix])
    lo, hi = np.percentile(deltas, [(1 - ci) / 2 * 100, (1 + ci) / 2 * 100])
    return {"delta": float(metric_fn(y, pb) - metric_fn(y, pa)), "ci_low": float(lo), "ci_high": float(hi), "n": n,
            "resamples": n_resamples, "seed": seed}


def label_preliminary(n, threshold=200):
    return "preliminary" if n < threshold else "preliminary (no significance claim; dependent cases, single period)"


def bootstrap_ci(metric_fn, y, pred, n_resamples=2000, seed=7, ci=0.95):
    y, p = _arr(y), _arr(pred)
    n = len(y)
    rng = np.random.default_rng(seed)
    vals = np.array([metric_fn(y[ix], p[ix]) for ix in (rng.integers(0, n, n) for _ in range(n_resamples))])
    lo, hi = np.percentile(vals, [(1 - ci) / 2 * 100, (1 + ci) / 2 * 100])
    return {"value": float(metric_fn(y, p)), "ci_low": float(lo), "ci_high": float(hi), "n": n}
