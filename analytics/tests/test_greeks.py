import math

import pytest
from scipy.stats import norm

import blackscholes as bs

BASE = dict(S=100.0, K=100.0, T=0.25, r=0.05, sigma=0.20)


def _ref_d1(S, K, T, r, sigma, q=0.0):
    return (math.log(S / K) + (r - q + 0.5 * sigma ** 2) * T) / (sigma * math.sqrt(T))


def test_reference_values_against_scipy():
    d1 = _ref_d1(**BASE)
    assert bs.gamma(**BASE) == pytest.approx(norm.pdf(d1) / (100 * 0.2 * 0.5), rel=1e-12)
    assert bs.vega(**BASE) == pytest.approx(100 * norm.pdf(d1) * 0.5, rel=1e-12)
    d2 = d1 - 0.2 * 0.5
    assert bs.rho(**BASE, option_type="call") == pytest.approx(100 * 0.25 * math.exp(-0.0125) * norm.cdf(d2))
    assert bs.rho(**BASE, option_type="put") == pytest.approx(-100 * 0.25 * math.exp(-0.0125) * norm.cdf(-d2))


def test_known_numbers_for_textbook_case():
    assert bs.gamma(**BASE) == pytest.approx(0.03928, abs=1e-4)
    assert bs.vega(**BASE) == pytest.approx(19.64, abs=0.01)
    assert bs.rho(**BASE, option_type="call") == pytest.approx(13.08, abs=0.01)  # 25*e^-0.0125*N(0.075)


@pytest.mark.parametrize("kind", ["call", "put"])
@pytest.mark.parametrize("q", [0.0, 0.03])
def test_greeks_match_finite_differences(kind, q):
    a = {**BASE, "q": q}
    h = 1e-4

    def p(**kw):
        return bs.price(**{**a, **kw}, option_type=kind)

    assert bs.delta(**a, option_type=kind) == pytest.approx((p(S=a["S"] + h) - p(S=a["S"] - h)) / (2 * h), abs=1e-6)
    assert bs.gamma(**a) == pytest.approx((p(S=a["S"] + h) - 2 * p() + p(S=a["S"] - h)) / h ** 2, abs=1e-5)
    assert bs.vega(**a) == pytest.approx((p(sigma=a["sigma"] + h) - p(sigma=a["sigma"] - h)) / (2 * h), abs=1e-5)
    assert bs.rho(**a, option_type=kind) == pytest.approx((p(r=a["r"] + h) - p(r=a["r"] - h)) / (2 * h), abs=1e-5)
    # theta = -dPrice/dT per calendar day
    fd_theta = -(p(T=a["T"] + h) - p(T=a["T"] - h)) / (2 * h) / 365.0
    assert bs.theta(**a, option_type=kind) == pytest.approx(fd_theta, abs=1e-6)


def test_put_call_parity_with_dividend_yield():
    a = {**BASE, "q": 0.04}
    lhs = bs.black_scholes_call(**a) - bs.black_scholes_put(**a)
    rhs = a["S"] * math.exp(-a["q"] * a["T"]) - a["K"] * math.exp(-a["r"] * a["T"])
    assert lhs == pytest.approx(rhs, abs=1e-9)


def test_default_dividend_is_zero_and_unchanged():
    assert bs.black_scholes_call(**BASE) == bs.black_scholes_call(**BASE, q=0.0)


def test_gamma_vega_same_for_call_and_put_and_positive():
    assert bs.gamma(**BASE) > 0 and bs.vega(**BASE) > 0


def test_greeks_bundle_has_all_fields():
    g = bs.greeks(**BASE, option_type="put")
    assert set(g) == {"price", "delta", "gamma", "vega", "theta_per_day", "rho"}


def test_invalid_inputs_rejected_for_new_greeks():
    for fn in (bs.gamma, bs.vega):
        with pytest.raises(ValueError):
            fn(**{**BASE, "sigma": 0})
    with pytest.raises(ValueError):
        bs.rho(**BASE, option_type="future")


def test_t3_report_reference_greeks():
    """Report T3: S=K=100, T=1, r=0.05, sigma=0.2."""
    a = dict(S=100.0, K=100.0, T=1.0, r=0.05, sigma=0.20)
    assert bs.delta(**a, option_type="call") == pytest.approx(0.6368, abs=5e-5)
    assert bs.delta(**a, option_type="put") == pytest.approx(-0.3632, abs=5e-5)
    theta_year = bs.theta(**a, option_type="call") * 365.0
    assert theta_year == pytest.approx(-6.414, abs=5e-4)
    assert bs.theta(**a, option_type="call") == pytest.approx(-0.0176, abs=5e-5)
    # finite-difference agreement (central differences)
    h = 1e-4
    p = lambda **kw: bs.price(**{**a, **kw}, option_type="call")
    assert bs.delta(**a, option_type="call") == pytest.approx((p(S=100 + h) - p(S=100 - h)) / (2 * h), abs=1e-6)
    fd_theta_year = -(p(T=1 + h) - p(T=1 - h)) / (2 * h)
    assert theta_year == pytest.approx(fd_theta_year, abs=1e-5)
