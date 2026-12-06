"""Flask route tests (offline, fixture data). Covers report Table 9.1 T4-T6."""
import pytest


def test_health(client):
    assert client.get("/health").get_json()["ok"] is True


def test_t4_invalid_ticker_is_clean_error(client):
    r = client.get("/trend?ticker=NOSUCH")
    assert r.status_code == 400 and "error" in r.get_json()
    assert client.get("/trend").status_code == 400


def test_t5_short_history(client, monkeypatch, reliance):
    import data
    short = reliance.head(30).copy()
    short.index = short.index.tz_localize("Asia/Kolkata")
    monkeypatch.setattr(data, "_download", lambda t, **k: short)
    data.clear_cache()
    r = client.get("/trend?ticker=RELIANCE.NS")
    assert r.status_code == 400 and "50" in r.get_json()["error"]


@pytest.mark.parametrize("query", [
    "strike=100&days=30&rate=0.05&volatility=0",
    "strike=100&days=30&rate=0.05&volatility=-0.2",
    "strike=100&days=0&rate=0.05",
    "strike=100&days=-5&rate=0.05",
    "strike=0&days=30&rate=0.05",
    "strike=abc&days=30&rate=0.05",
    "strike=100&days=30&rate=nan",
])
def test_t6_non_positive_inputs_rejected(client, query):
    r = client.get(f"/options?ticker=RELIANCE.NS&{query}")
    assert r.status_code == 400 and "error" in r.get_json()


def test_t6_rate_decimal_is_echoed(client):
    r = client.get("/options?ticker=RELIANCE.NS&strike=1500&days=30&rate=0.05")
    body = r.get_json()
    assert r.status_code == 200
    assert body["assumptions"]["risk_free_rate"] == 0.05
    assert body["assumptions"]["dividend_yield"] == 0
    assert "365" in body["assumptions"]["time_convention"] and "252" in body["assumptions"]["time_convention"]
    assert len(body["scenarios"]) == 5
    for leg in ("call", "put"):
        assert {"price", "delta", "gamma", "vega", "theta_per_day", "rho"} <= set(body[leg])


def test_options_as_of_uses_only_past_data(client):
    r = client.get("/options?ticker=RELIANCE.NS&strike=1400&days=30&rate=0.05&as_of=2025-03-14")
    body = r.get_json()
    assert body["inputs"]["lastBarDate"] <= "2025-03-14"


def test_monte_carlo_cross_check_option(client):
    r = client.get("/options?ticker=RELIANCE.NS&strike=1500&days=60&rate=0.05&mc=1&seed=1")
    b = r.get_json()
    assert abs(b["monteCarlo"]["call"]["price"] - b["call"]["price"]) < 5 * b["monteCarlo"]["call"]["std_error"]


def test_outlook_route(client):
    b = client.get("/outlook?ticker=RELIANCE.NS").get_json()
    assert b["outlook"]["label"] in {"Bullish", "Bearish", "Neutral"}
    assert set(b["uncertainty"]) >= {"dataCompleteness", "dataRecencyDays", "indicatorAgreement", "conflictCount"}


def test_bad_as_of(client):
    assert client.get("/trend?ticker=RELIANCE.NS&as_of=notadate").status_code == 400


def test_marketrisk_route(client):
    b = client.get("/marketrisk?ticker=RELIANCE.NS&benchmark=^NSEI").get_json()
    m = b["metrics"]
    assert -1 <= m["correlation"] <= 1 and m["beta"] is not None
    assert m["direction20d"] in {"agree", "disagree"}


def test_implied_vol_route_round_trip(client):
    import blackscholes as bs
    p = bs.black_scholes_call(100, 100, 30 / 365, 0.05, 0.3)
    b = client.get(f"/impliedvol?price={p}&spot=100&strike=100&days=30&rate=0.05&type=call").get_json()
    assert b["impliedVolatility"] == pytest.approx(0.3, abs=1e-6)
    assert client.get("/impliedvol?price=500&spot=100&strike=100&days=30&rate=0.05").status_code == 400
