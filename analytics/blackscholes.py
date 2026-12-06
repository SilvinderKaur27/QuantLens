"""Black-Scholes-Merton pricing for European options with a continuous
dividend yield ``q`` (default 0, i.e. plain Black-Scholes).

Conventions (documented because they are easy to get wrong):
  * T is in years. Callers in this project use days/365 for T while
    volatility is annualised with sqrt(252). This mixed convention is kept
    deliberately and is reported in every API response (``assumptions``).
  * theta()  -> per CALENDAR day: annual theta / 365.
  * vega()   -> dPrice/dSigma per 1.00 (100 vol points). vega/100 is the
                price change for one volatility point.
  * rho()    -> dPrice/dr per 1.00 (100 rate points). rho/100 is per 1%.
  * gamma()  -> d2Price/dS2.
"""
from math import erf, exp, isfinite, log, pi, sqrt


def norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + erf(x / sqrt(2.0)))


def norm_pdf(x: float) -> float:
    return (1 / sqrt(2.0 * pi)) * exp(-x * x / 2.0)


def _validate_inputs(S, K, T, r, sigma, q=0.0):
    values = {"S": S, "K": K, "T": T, "r": r, "sigma": sigma, "q": q}
    for name, value in values.items():
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{name} must be a number.")
        if not isfinite(value):
            raise ValueError(f"{name} must be finite.")
    if S <= 0:
        raise ValueError("S must be positive.")
    if K <= 0:
        raise ValueError("K must be positive.")
    if T <= 0:
        raise ValueError("T must be positive.")
    if sigma <= 0:
        raise ValueError("sigma must be positive.")


def _check_type(option_type):
    if option_type not in ("call", "put"):
        raise ValueError("option_type must be 'call' or 'put'.")


def _d1_d2(S, K, T, r, sigma, q=0.0):
    _validate_inputs(S, K, T, r, sigma, q)
    d1 = (log(S / K) + (r - q + 0.5 * sigma ** 2) * T) / (sigma * sqrt(T))
    return d1, d1 - sigma * sqrt(T)


def black_scholes_call(S, K, T, r, sigma, q=0.0) -> float:
    d1, d2 = _d1_d2(S, K, T, r, sigma, q)
    return S * exp(-q * T) * norm_cdf(d1) - K * exp(-r * T) * norm_cdf(d2)


def black_scholes_put(S, K, T, r, sigma, q=0.0) -> float:
    d1, d2 = _d1_d2(S, K, T, r, sigma, q)
    return K * exp(-r * T) * norm_cdf(-d2) - S * exp(-q * T) * norm_cdf(-d1)


def price(S, K, T, r, sigma, option_type="call", q=0.0) -> float:
    _check_type(option_type)
    fn = black_scholes_call if option_type == "call" else black_scholes_put
    return fn(S, K, T, r, sigma, q)


def delta(S, K, T, r, sigma, option_type="call", q=0.0) -> float:
    _check_type(option_type)
    d1, _ = _d1_d2(S, K, T, r, sigma, q)
    disc = exp(-q * T)
    return disc * norm_cdf(d1) if option_type == "call" else disc * (norm_cdf(d1) - 1.0)


def gamma(S, K, T, r, sigma, q=0.0) -> float:
    d1, _ = _d1_d2(S, K, T, r, sigma, q)
    return exp(-q * T) * norm_pdf(d1) / (S * sigma * sqrt(T))


def vega(S, K, T, r, sigma, q=0.0) -> float:
    d1, _ = _d1_d2(S, K, T, r, sigma, q)
    return S * exp(-q * T) * norm_pdf(d1) * sqrt(T)


def rho(S, K, T, r, sigma, option_type="call", q=0.0) -> float:
    _check_type(option_type)
    _, d2 = _d1_d2(S, K, T, r, sigma, q)
    if option_type == "call":
        return K * T * exp(-r * T) * norm_cdf(d2)
    return -K * T * exp(-r * T) * norm_cdf(-d2)


def theta(S, K, T, r, sigma, option_type="call", q=0.0) -> float:
    """Theta per calendar day (annual theta / 365)."""
    _check_type(option_type)
    d1, d2 = _d1_d2(S, K, T, r, sigma, q)
    decay = -S * exp(-q * T) * norm_pdf(d1) * sigma / (2.0 * sqrt(T))
    disc_k = K * exp(-r * T)
    if option_type == "call":
        annual = decay - r * disc_k * norm_cdf(d2) + q * S * exp(-q * T) * norm_cdf(d1)
    else:
        annual = decay + r * disc_k * norm_cdf(-d2) - q * S * exp(-q * T) * norm_cdf(-d1)
    return annual / 365.0


def greeks(S, K, T, r, sigma, option_type="call", q=0.0) -> dict:
    return {
        "price": price(S, K, T, r, sigma, option_type, q),
        "delta": delta(S, K, T, r, sigma, option_type, q),
        "gamma": gamma(S, K, T, r, sigma, q),
        "vega": vega(S, K, T, r, sigma, q),
        "theta_per_day": theta(S, K, T, r, sigma, option_type, q),
        "rho": rho(S, K, T, r, sigma, option_type, q),
    }


IV_LOW, IV_HIGH = 1e-6, 5.0


def implied_volatility(market_price, S, K, T, r, option_type="call", q=0.0,
                       tol=1e-10, max_iter=100) -> float:
    """Implied volatility by safeguarded Newton (bisection fallback).

    Raises ValueError when the price violates no-arbitrage bounds or no
    volatility in [1e-6, 5.0] reproduces it.
    """
    _check_type(option_type)
    _validate_inputs(S, K, T, r, 0.2, q)
    if isinstance(market_price, bool) or not isinstance(market_price, (int, float)) \
            or not isfinite(market_price):
        raise ValueError("market_price must be a finite number.")
    fwd_s, disc_k = S * exp(-q * T), K * exp(-r * T)
    if option_type == "call":
        lower, upper = max(fwd_s - disc_k, 0.0), fwd_s
    else:
        lower, upper = max(disc_k - fwd_s, 0.0), disc_k
    if market_price <= lower + 1e-12 or market_price >= upper - 1e-12:
        raise ValueError(
            f"Price {market_price} is outside the no-arbitrage range "
            f"({lower:.6f}, {upper:.6f}) for a European {option_type}.")

    lo, hi = IV_LOW, IV_HIGH
    if price(S, K, T, r, lo, option_type, q) > market_price or \
            price(S, K, T, r, hi, option_type, q) < market_price:
        raise ValueError("No implied volatility in [1e-6, 5.0] reproduces this price.")

    sigma = 0.2
    for _ in range(max_iter):
        diff = price(S, K, T, r, sigma, option_type, q) - market_price
        if abs(diff) < tol:
            return sigma
        if diff > 0:
            hi = sigma
        else:
            lo = sigma
        v = vega(S, K, T, r, sigma, q)
        nxt = sigma - diff / v if v > 1e-12 else None
        if nxt is None or not (lo < nxt < hi):
            nxt = 0.5 * (lo + hi)  # bisection fallback
        sigma = nxt
    if abs(price(S, K, T, r, sigma, option_type, q) - market_price) < 1e-6:
        return sigma
    raise ValueError("Implied volatility solver did not converge.")


if __name__ == "__main__":
    inputs = {"S": 100.0, "K": 100.0, "T": 0.25, "r": 0.05, "sigma": 0.20}
    print("call", greeks(**inputs, option_type="call"))
    print("put ", greeks(**inputs, option_type="put"))
