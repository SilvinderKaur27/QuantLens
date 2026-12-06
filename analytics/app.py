"""QuantLens analytics service (Flask). All numbers are computed here."""
import math
import os

from flask import Flask, jsonify, request

import blackscholes as bs
from confidence import build_uncertainty, classify_outlook
from data import get_stock_data_cached
from fundamentals import get_fundamentals
from get_trend import calculate_trend
from historical_volatility import calculate_historical_volatility
from marketrisk import compute_market_risk
from montecarlo import mc_european
import news_retrieval
import optionschain

app = Flask(__name__)

HV_WINDOW_SESSIONS = 126          # ~6 months; keeps the original volatility window
SCENARIO_CHANGES = [-0.10, -0.05, 0.0, 0.05, 0.10]
DEFAULT_BENCHMARK = "^NSEI"
TIME_CONVENTION = (
    "Time to expiry T = days/365 (calendar), volatility annualised with sqrt(252) "
    "(trading days). The mixed convention is intentional and documented, not an error."
)


def _ticker():
    return request.args.get("ticker", "").strip().upper()


def _as_of():
    value = request.args.get("as_of") or None
    if value is not None:
        import pandas as pd
        try:
            pd.Timestamp(value)
        except Exception:
            raise ValueError("as_of must be a date such as 2025-03-14.")
    return value


def _error(error, status):
    return jsonify(error=error), status


def _num_arg(name, required=True, default=None):
    raw = request.args.get(name)
    if raw is None or raw == "":
        if required:
            raise ValueError(f"{name} is required.")
        return default
    try:
        value = float(raw)
    except (TypeError, ValueError):
        raise ValueError(f"{name} must be a valid number.")
    if not math.isfinite(value):
        raise ValueError(f"{name} must be finite.")
    return value


@app.errorhandler(Exception)
def unhandled(error):
    from werkzeug.exceptions import HTTPException
    if isinstance(error, HTTPException):
        return jsonify(error=error.description), error.code
    app.logger.exception("Unhandled analytics error.")
    return jsonify(error="Unexpected analytics error."), 502


@app.get("/health")
def health():
    return jsonify(ok=True, service="stock-helper-analytics")


@app.get("/prices")
def prices():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    try:
        as_of = _as_of()
        period = request.args.get("range") or None
        kw = {"period": period} if period else {}
        df = get_stock_data_cached(ticker, as_of=as_of, **kw)
        history = [
            {"date": d.strftime("%Y-%m-%d"), "open": round(float(r["Open"]), 2),
             "high": round(float(r["High"]), 2), "low": round(float(r["Low"]), 2),
             "close": round(float(r["Close"]), 2), "volume": int(r["Volume"])}
            for d, r in df.iterrows()
        ]
        return jsonify(ticker=ticker, lastClose=history[-1]["close"], count=len(history),
                       history=history, stale=bool(df.attrs.get("stale", False)))
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("Failed to fetch stock prices.")
        return _error("Unable to fetch stock price data. Please try again.", 502)


@app.get("/trend")
def trend():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    try:
        return jsonify(calculate_trend(ticker, as_of=_as_of()))
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("Trend calculation failed.")
        return _error("Unable to calculate trend indicators.", 502)


@app.get("/outlook")
def outlook():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    try:
        t = calculate_trend(ticker, as_of=_as_of())
        o = classify_outlook(t)
        return jsonify(ticker=ticker, outlook=o, uncertainty=build_uncertainty(t, o),
                       indicators=t, lastBarDate=t["lastBarDate"], stale=t["stale"],
                       note="Indicator-alignment heuristic. Not a probability of any price move.")
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("Outlook calculation failed.")
        return _error("Unable to calculate the outlook.", 502)


@app.get("/marketrisk")
def marketrisk():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    benchmark = (request.args.get("benchmark") or DEFAULT_BENCHMARK).strip().upper()
    try:
        as_of = _as_of()
        stock = get_stock_data_cached(ticker, as_of=as_of)
        bench = get_stock_data_cached(benchmark, as_of=as_of)
        result = compute_market_risk(stock, bench)
        bench_trend = calculate_trend(benchmark, as_of=as_of)
        return jsonify(ticker=ticker, benchmark=benchmark, asOf=as_of, metrics=result,
                       benchmarkTrend=bench_trend, benchmarkOutlook=classify_outlook(bench_trend),
                       stale=bool(stock.attrs.get("stale") or bench.attrs.get("stale")))
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("Market-risk calculation failed.")
        return _error("Unable to calculate market-risk metrics.", 502)


def _option_block(spot, strike, T, rate, vol, q, kind):
    g = bs.greeks(spot, strike, T, rate, vol, kind, q)
    return {
        "price": round(g["price"], 6), "delta": round(g["delta"], 6),
        "gamma": round(g["gamma"], 8), "vega": round(g["vega"], 6),
        "vega_per_vol_point": round(g["vega"] / 100.0, 6),
        "theta_per_day": round(g["theta_per_day"], 6),
        "rho": round(g["rho"], 6), "rho_per_rate_point": round(g["rho"] / 100.0, 6),
    }


@app.get("/options")
def options():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    try:
        strike = _num_arg("strike")
        days = _num_arg("days")
        rate = _num_arg("rate")
        supplied_vol = _num_arg("volatility", required=False)
        q = _num_arg("dividend_yield", required=False, default=0.0)
        as_of = _as_of()
    except ValueError as error:
        return _error(str(error), 400)

    if strike <= 0:
        return _error("Strike must be greater than zero.", 400)
    if days <= 0:
        return _error("Days to expiry must be greater than zero.", 400)
    if supplied_vol is not None and supplied_vol <= 0:
        return _error("Volatility must be greater than zero.", 400)

    try:
        df = get_stock_data_cached(ticker, as_of=as_of)
        if df.empty or "Close" not in df.columns:
            return _error("No stock price data found for this ticker.", 404)
        spot = float(df["Close"].iloc[-1])
        if not math.isfinite(spot) or spot <= 0:
            return _error("Latest stock price is invalid.", 502)

        if supplied_vol is None:
            window = df["Close"].tail(HV_WINDOW_SESSIONS)
            vol = calculate_historical_volatility(window)
            vol_source = "annualized historical volatility"
        else:
            vol, vol_source = supplied_vol, "user-supplied volatility"

        T = days / 365.0

        def at(scenario_spot):
            return {"call": _option_block(scenario_spot, strike, T, rate, vol, q, "call"),
                    "put": _option_block(scenario_spot, strike, T, rate, vol, q, "put")}

        base = at(spot)
        scenarios = []
        for change in SCENARIO_CHANGES:
            s = spot * (1 + change)
            res = at(s)
            scenarios.append({"stock_change_percent": round(change * 100, 2),
                              "scenario_spot": round(s, 4), "call": res["call"], "put": res["put"]})

        body = dict(
            ticker=ticker, model="Black-Scholes-Merton" if q else "Black-Scholes",
            exercise_style="European",
            assumptions={
                "risk_free_rate": rate, "volatility": round(vol, 8),
                "volatility_source": vol_source,
                "volatility_window_sessions": HV_WINDOW_SESSIONS if supplied_vol is None else None,
                "days_to_expiry": days, "time_to_expiry_years": T,
                "dividend_yield": q, "time_convention": TIME_CONVENTION,
                "theta_convention": "per calendar day (annual theta / 365)",
            },
            inputs={"spot": round(spot, 4), "strike": strike,
                    "lastBarDate": df.index[-1].strftime("%Y-%m-%d")},
            call=base["call"], put=base["put"], scenarios=scenarios,
            price_source="Latest available closing price; not necessarily a live quote.",
            stale=bool(df.attrs.get("stale", False)),
        )
        if request.args.get("mc") in ("1", "true"):
            seed = int(_num_arg("seed", required=False, default=42))
            body["monteCarlo"] = {
                "call": mc_european(spot, strike, T, rate, vol, "call", q, seed=seed),
                "put": mc_european(spot, strike, T, rate, vol, "put", q, seed=seed),
            }
        return jsonify(body)
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("Option pricing failed.")
        return _error("Unable to calculate option prices.", 502)


@app.get("/fundamentals")
def fundamentals_route():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    if request.args.get("as_of"):
        return _error("Fundamentals have no point-in-time source; as_of is not supported.", 400)
    try:
        return jsonify(get_fundamentals(ticker))
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("Fundamentals failed.")
        return _error("Unable to fetch fundamentals.", 502)


def _news_store():
    if os.environ.get("QUANTLENS_EMBEDDING") == "hash":      # offline / CI
        return news_retrieval.get_store(embedding_function=news_retrieval.HashEmbedding())
    return news_retrieval.get_store()


@app.get("/news")
def news():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    try:
        as_of = _as_of()
        days = int(_num_arg("days", required=False, default=14))
        k = int(_num_arg("limit", required=False, default=10))
        store = _news_store()
        refresh = None
        if request.args.get("refresh", "1") not in ("0", "false"):
            refresh = news_retrieval.refresh_news(store, ticker, as_of, window_days=days)
        rows = store.retrieve(ticker, as_of=as_of, query=request.args.get("q"), k=k, since_days=days)
        cutoff = news_retrieval.decision_timestamp(as_of)
        return jsonify(ticker=ticker, asOf=as_of, decisionTimestamp=cutoff.isoformat(),
                       count=len(rows), articles=rows, refresh=refresh,
                       note="Headline + snippet only; full article text is not retrieved.")
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("News retrieval failed.")
        return _error("Unable to retrieve news.", 502)


@app.get("/optionschain")
def optionschain_route():
    ticker = _ticker()
    if not ticker:
        return _error("Ticker is required.", 400)
    try:
        return jsonify(optionschain.summarize_chain(ticker, rate=_num_arg("rate", required=False, default=0.065)))
    except ValueError as error:
        return _error(str(error), 400)
    except Exception:
        app.logger.exception("Options chain failed.")
        return jsonify(ticker=ticker, available=False, reason="Options data source error.", source="yfinance")


@app.get("/impliedvol")
def impliedvol():
    """Implied volatility from a market option price (Newton + bisection)."""
    try:
        args = {n: _num_arg(n) for n in ("price", "spot", "strike", "days", "rate")}
        q = _num_arg("dividend_yield", required=False, default=0.0)
        kind = (request.args.get("type") or "call").lower()
        iv = bs.implied_volatility(args["price"], args["spot"], args["strike"],
                                   args["days"] / 365.0, args["rate"], kind, q)
        return jsonify(impliedVolatility=iv, type=kind, time_convention=TIME_CONVENTION)
    except ValueError as error:
        return _error(str(error), 400)


if __name__ == "__main__":
    app.run(host=os.environ.get("ANALYTICS_HOST", "127.0.0.1"),
            port=int(os.environ.get("ANALYTICS_PORT", "5001")),
            debug=os.environ.get("FLASK_DEBUG") == "1")
