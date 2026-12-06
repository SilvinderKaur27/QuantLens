import threading

import pandas as pd
import pytest

import data


def test_as_of_truncates_strictly(fake_market):
    df = data.get_stock_data("RELIANCE.NS", as_of="2025-06-30")
    assert df.index.max() <= pd.Timestamp("2025-06-30")
    assert df.index.tz is None
    assert (df.index > pd.Timestamp("2025-06-30")).sum() == 0


def test_as_of_with_tz_aware_cutoff(fake_market):
    df = data.get_stock_data("RELIANCE.NS", as_of=pd.Timestamp("2025-06-30", tz="Asia/Kolkata"))
    assert df.index.max() <= pd.Timestamp("2025-06-30")


def test_as_of_before_data_raises(fake_market):
    with pytest.raises(ValueError):
        data.get_stock_data("RELIANCE.NS", as_of="2019-01-01")


def test_t4_invalid_ticker(fake_market):
    with pytest.raises(ValueError, match="No price data"):
        data.get_stock_data("NOSUCHTICKER")
    with pytest.raises(ValueError):
        data.get_stock_data("   ")


def test_cache_hit_avoids_second_download(fake_market):
    data.get_stock_data_cached("RELIANCE.NS")
    data.get_stock_data_cached("RELIANCE.NS")
    assert len(fake_market.calls) == 1


def test_cache_key_distinguishes_ranges(fake_market):
    data.get_stock_data_cached("RELIANCE.NS")
    data.get_stock_data_cached("RELIANCE.NS", as_of="2025-06-30")
    assert len(fake_market.calls) == 2


def test_stale_fallback_is_flagged(fake_market, monkeypatch):
    data.get_stock_data_cached("RELIANCE.NS")

    def boom(*a, **k):
        raise ConnectionError("network down")
    monkeypatch.setattr(data, "_download", boom)
    df = data.get_stock_data_cached("RELIANCE.NS", max_age_seconds=0)
    assert df.attrs["stale"] is True


def test_no_cache_and_failure_raises(fake_market, monkeypatch):
    def boom(*a, **k):
        raise ConnectionError("down")
    monkeypatch.setattr(data, "_download", boom)
    with pytest.raises(ConnectionError):
        data.get_stock_data_cached("RELIANCE.NS")


def test_cache_is_thread_safe(fake_market):
    errors = []

    def work():
        try:
            for _ in range(20):
                data.get_stock_data_cached("RELIANCE.NS")
        except Exception as e:  # pragma: no cover
            errors.append(e)

    threads = [threading.Thread(target=work) for _ in range(8)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert not errors


def test_returned_frame_is_a_copy(fake_market):
    a = data.get_stock_data_cached("RELIANCE.NS")
    a.iloc[0, 0] = -1
    assert data.get_stock_data_cached("RELIANCE.NS").iloc[0, 0] != -1
