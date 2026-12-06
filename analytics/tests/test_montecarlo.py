import pytest

import blackscholes as bs
from montecarlo import mc_european

BASE = dict(S=100.0, K=100.0, T=0.5, r=0.05, sigma=0.25)


@pytest.mark.parametrize("kind", ["call", "put"])
@pytest.mark.parametrize("antithetic", [True, False])
def test_matches_black_scholes_within_confidence_interval(kind, antithetic):
    exact = bs.price(**BASE, option_type=kind)
    mc = mc_european(**BASE, option_type=kind, n_paths=200_000, seed=7, antithetic=antithetic)
    assert abs(mc["price"] - exact) < 4 * mc["std_error"]
    assert mc["std_error"] > 0


def test_seed_reproducible():
    a = mc_european(**BASE, seed=11, n_paths=10_000)
    b = mc_european(**BASE, seed=11, n_paths=10_000)
    assert a["price"] == b["price"]


def test_antithetic_reduces_standard_error():
    plain = mc_european(**BASE, seed=3, n_paths=100_000, antithetic=False)
    anti = mc_european(**BASE, seed=3, n_paths=100_000, antithetic=True)
    assert anti["std_error"] < plain["std_error"]


def test_dividend_yield_supported():
    exact = bs.black_scholes_call(**BASE, q=0.03)
    mc = mc_european(**BASE, q=0.03, n_paths=200_000, seed=5)
    assert abs(mc["price"] - exact) < 4 * mc["std_error"]


def test_invalid_inputs():
    with pytest.raises(ValueError):
        mc_european(**{**BASE, "sigma": -1})
    with pytest.raises(ValueError):
        mc_european(**BASE, n_paths=1)
