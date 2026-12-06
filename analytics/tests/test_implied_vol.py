import pytest

import blackscholes as bs

BASE = dict(S=100.0, K=105.0, T=0.5, r=0.05)


@pytest.mark.parametrize("kind", ["call", "put"])
@pytest.mark.parametrize("sigma", [0.05, 0.2, 0.8, 2.5])
@pytest.mark.parametrize("q", [0.0, 0.02])
def test_round_trip_price_iv_price(kind, sigma, q):
    p = bs.price(sigma=sigma, option_type=kind, q=q, **BASE)
    iv = bs.implied_volatility(p, option_type=kind, q=q, **BASE)
    assert iv == pytest.approx(sigma, abs=1e-5)
    assert bs.price(sigma=iv, option_type=kind, q=q, **BASE) == pytest.approx(p, abs=1e-7)


def test_deep_otm_uses_bisection_fallback():
    p = bs.price(S=100, K=200, T=0.1, r=0.05, sigma=0.4, option_type="call")
    iv = bs.implied_volatility(p, S=100, K=200, T=0.1, r=0.05, option_type="call")
    assert iv == pytest.approx(0.4, abs=1e-3)


@pytest.mark.parametrize("kind,price", [
    ("call", 0.0), ("call", 100.0), ("call", 150.0),   # at/above spot
    ("put", 0.0), ("put", 200.0),
    ("call", 1.0),   # below the lower bound S - K*exp(-rT) = 11.1
])
def test_no_arbitrage_violations_rejected(kind, price):
    with pytest.raises(ValueError):
        bs.implied_volatility(price, S=100, K=90, T=0.5, r=0.05, option_type=kind)


def test_non_finite_price_rejected():
    with pytest.raises(ValueError):
        bs.implied_volatility(float("nan"), **BASE)


def test_invalid_contract_inputs_rejected():
    with pytest.raises(ValueError):
        bs.implied_volatility(5.0, S=100, K=100, T=0, r=0.05)
