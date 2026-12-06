from data import get_stock_data_cached
from indicators import compute_indicators


def calculate_trend(ticker: str, as_of=None) -> dict:
    """Indicators for ``ticker``; with ``as_of`` only data dated <= as_of are used."""
    ticker = ticker.strip().upper()
    df = get_stock_data_cached(ticker, as_of=as_of)
    result = compute_indicators(df)
    result = {"ticker": ticker, **result}
    result["lastBarDate"] = df.index[-1].strftime("%Y-%m-%d")
    result["barsUsed"] = int(len(df))
    result["asOf"] = str(as_of) if as_of else None
    result["stale"] = bool(df.attrs.get("stale", False))
    return result
