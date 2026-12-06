from pathlib import Path

import pandas as pd
import pytest

import data

FIXTURES = Path(__file__).parent / "fixtures"


def load_fixture(name):
    return pd.read_csv(FIXTURES / name, index_col="Date", parse_dates=True)


@pytest.fixture
def reliance():
    return load_fixture("reliance_2025.csv")


@pytest.fixture
def nsei():
    return load_fixture("nsei_2025.csv")


@pytest.fixture
def fake_market(monkeypatch, reliance, nsei):
    """Replace the network call with fixture data (tz-aware like yfinance)."""
    data.clear_cache()
    calls = []

    def fake_download(ticker, **kwargs):
        calls.append((ticker, kwargs))
        frames = {"RELIANCE.NS": reliance, "^NSEI": nsei}
        if ticker not in frames:
            return pd.DataFrame()
        df = frames[ticker].copy()
        df.index = df.index.tz_localize("Asia/Kolkata")
        end = kwargs.get("end")
        if end:
            df = df[df.index.tz_localize(None) < pd.Timestamp(end)]
        return df

    monkeypatch.setattr(data, "_download", fake_download)
    fake_download.calls = calls
    yield fake_download
    data.clear_cache()


@pytest.fixture
def client(fake_market):
    import app as app_module
    app_module.app.config.update(TESTING=True)
    return app_module.app.test_client()
