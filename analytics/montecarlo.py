"""Seeded Monte Carlo pricer for European options under geometric Brownian
motion, with antithetic variates and a reported standard error."""
from math import exp, isfinite, sqrt

import numpy as np

from blackscholes import _check_type, _validate_inputs


def mc_european(S, K, T, r, sigma, option_type="call", q=0.0,
                n_paths=100_000, seed=None, antithetic=True) -> dict:
    _check_type(option_type)
    _validate_inputs(S, K, T, r, sigma, q)
    if not isinstance(n_paths, int) or n_paths < 2:
        raise ValueError("n_paths must be an integer >= 2.")
    rng = np.random.default_rng(seed)
    drift = (r - q - 0.5 * sigma ** 2) * T
    vol = sigma * sqrt(T)
    sign = 1.0 if option_type == "call" else -1.0

    def payoff(z):
        st = S * np.exp(drift + vol * z)
        return np.maximum(sign * (st - K), 0.0)

    if antithetic:
        n_pairs = max(n_paths // 2, 2)
        z = rng.standard_normal(n_pairs)
        samples = 0.5 * (payoff(z) + payoff(-z))      # one observation per pair
    else:
        samples = payoff(rng.standard_normal(n_paths))
    disc = exp(-r * T)
    n = len(samples)
    price = float(disc * samples.mean())
    se = float(disc * samples.std(ddof=1) / sqrt(n))
    if not (isfinite(price) and isfinite(se)):
        raise ValueError("Monte Carlo produced a non-finite result.")
    return {
        "price": price,
        "std_error": se,
        "ci95": (price - 1.96 * se, price + 1.96 * se),
        "n_paths": 2 * n if antithetic else n,
        "antithetic": antithetic,
        "seed": seed,
    }
