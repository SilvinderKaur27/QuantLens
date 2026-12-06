"""Price-data access with as-of truncation, a thread-safe cache and stale fallback.

Public API (old callers keep working):
    get_stock_data(ticker, period="2y", start=None, end=None, as_of=None)
    get_stock_data_cached(ticker, max_age_seconds=300, **same_range_args)
    get_historical_stock_data(ticker, start_date, end_date, save_csv=True)

Leakage rule: when ``as_of`` is given, every row dated after ``as_of`` is
removed (strictly ``date <= as_of``) *after* the data are fetched, so the
truncation holds no matter what the upstream range was.
"""
import threading
import time
from pathlib import Path

import pandas as pd
import yfinance as yf

REQUIRED_COLUMNS = ["Open", "High", "Low", "Close", "Volume"]
DEFAULT_PERIOD = "2y"
AS_OF_LOOKBACK_DAYS = 800  # calendar days fetched before an as_of date

_cache = {}
_cache_lock = threading.Lock()


def _download(ticker, **kwargs):
    """Single choke point for network access (tests monkeypatch this)."""
    return yf.Ticker(ticker).history(interval="1d", auto_adjust=True, **kwargs)


def _clean(df, ticker):
    if df is None or df.empty:
        raise ValueError(f"No price data found for '{ticker}'.")
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"Missing price columns: {missing}")
    df = df[REQUIRED_COLUMNS].copy()
    if getattr(df.index, "tz", None) is not None:
        df.index = df.index.tz_localize(None)
    df.index = pd.DatetimeIndex(df.index).normalize()
    df.index.name = "Date"
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df = df.dropna(subset=["Open", "High", "Low", "Close"])
    if df.empty:
        raise ValueError(f"No usable price data found for {ticker}.")
    return df


def truncate_as_of(df, as_of):
    """Keep rows dated <= as_of (date comparison, timezone-safe)."""
    if as_of is None:
        return df
    cutoff = pd.Timestamp(as_of)
    if cutoff.tzinfo is not None:
        cutoff = cutoff.tz_localize(None)
    cutoff = cutoff.normalize()
    out = df[df.index <= cutoff]
    if out.empty:
        raise ValueError(f"No price data on or before {cutoff.date()}.")
    return out


def _range_kwargs(period, start, end, as_of):
    if as_of is not None:
        cutoff = pd.Timestamp(as_of).normalize()
        s = start or (cutoff - pd.Timedelta(days=AS_OF_LOOKBACK_DAYS)).strftime("%Y-%m-%d")
        e = (cutoff + pd.Timedelta(days=1)).strftime("%Y-%m-%d")
        return {"start": s, "end": e}
    if start or end:
        kw = {}
        if start:
            kw["start"] = pd.Timestamp(start).strftime("%Y-%m-%d")
        if end:
            kw["end"] = pd.Timestamp(end).strftime("%Y-%m-%d")
        return kw
    return {"period": period or DEFAULT_PERIOD}


def get_stock_data(ticker, period=DEFAULT_PERIOD, start=None, end=None, as_of=None):
    ticker = (ticker or "").strip().upper()
    if not ticker:
        raise ValueError("Ticker is required.")
    df = _clean(_download(ticker, **_range_kwargs(period, start, end, as_of)), ticker)
    return truncate_as_of(df, as_of)


def get_stock_data_cached(ticker, max_age_seconds=300, period=DEFAULT_PERIOD,
                          start=None, end=None, as_of=None, allow_stale=True):
    """Cached fetch. On upstream failure returns the expired cache entry with
    ``df.attrs['stale']=True`` instead of raising (never silent: the flag and
    ``fetched_at`` travel with the frame)."""
    ticker = (ticker or "").strip().upper()
    if not ticker:
        raise ValueError("Ticker is required.")
    key = (ticker, period if not (start or end or as_of) else None,
           str(pd.Timestamp(start).date()) if start else None,
           str(pd.Timestamp(end).date()) if end else None,
           str(pd.Timestamp(as_of).normalize().date()) if as_of else None)
    now = time.time()
    with _cache_lock:
        hit = _cache.get(key)
    if hit and now - hit[0] < max_age_seconds:
        out = hit[1].copy()
        out.attrs.update(stale=False, fetched_at=hit[0])
        return out
    try:
        df = get_stock_data(ticker, period=period, start=start, end=end, as_of=as_of)
    except ValueError:
        raise
    except Exception:
        if allow_stale and hit:
            out = hit[1].copy()
            out.attrs.update(stale=True, fetched_at=hit[0])
            return out
        raise
    with _cache_lock:
        _cache[key] = (now, df)
    out = df.copy()
    out.attrs.update(stale=False, fetched_at=now)
    return out


def clear_cache():
    with _cache_lock:
        _cache.clear()


def get_historical_stock_data(ticker, start_date, end_date, save_csv=True):
    ticker = ticker.strip().upper()
    if not ticker:
        raise ValueError("Ticker is required.")
    start, end = pd.Timestamp(start_date), pd.Timestamp(end_date)
    if start >= end:
        raise ValueError("Start date must be earlier than end date.")
    df = _download(ticker, start=start.strftime("%Y-%m-%d"), end=end.strftime("%Y-%m-%d"))
    df = _clean(df, ticker)
    if save_csv:
        out_dir = Path(__file__).parent / "data" / "historical"
        out_dir.mkdir(parents=True, exist_ok=True)
        path = out_dir / f"{ticker.replace('.', '_')}_{start:%Y%m%d}_{end:%Y%m%d}.csv"
        df.to_csv(path)
        print(f"Saved historical data to: {path}")
    return df
