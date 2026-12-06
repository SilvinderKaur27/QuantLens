from datetime import datetime, timedelta, timezone

import pytest

import news_retrieval as nr

NOW = datetime(2025, 3, 14, 9, 0, tzinfo=timezone.utc)


def art(title, days_ago=0, url=None, source="Mint", snippet="", hours=0):
    return {"title": title, "url": url if url is not None else f"https://x.com/{title.replace(' ', '-')}",
            "source": source, "snippet": snippet, "published_at": NOW - timedelta(days=days_ago) + timedelta(hours=hours),
            "provider": "test"}


@pytest.fixture
def store(tmp_path):
    return nr.NewsStore(tmp_path / "chroma", embedding_function=nr.HashEmbedding())


def test_decision_timestamp_date_means_nse_close():
    assert nr.decision_timestamp("2025-03-14") == datetime(2025, 3, 14, 10, 0, tzinfo=timezone.utc)
    t = nr.decision_timestamp("2025-03-14T04:00:00+00:00")
    assert t.hour == 4


def test_retrieval_never_returns_future_articles(store):
    store.ingest([art("old news one", 5), art("today morning", 0, hours=-2),
                  art("after close leak", 0, hours=+3),      # 12:00 UTC > 10:00 UTC cutoff
                  art("next day leak", -1)], "RELIANCE.NS")
    rows = store.retrieve("RELIANCE.NS", as_of="2025-03-14")
    titles = {r["title"] for r in rows}
    assert titles == {"old news one", "today morning"}
    assert all(r["published_ts"] <= nr.decision_timestamp("2025-03-14").timestamp() for r in rows)


def test_as_of_in_the_past_excludes_later_articles(store):
    store.ingest([art("mar 9 story", 5), art("mar 14 story", 0, hours=-3)], "RELIANCE.NS")
    rows = store.retrieve("RELIANCE.NS", as_of="2025-03-10")
    assert [r["title"] for r in rows] == ["mar 9 story"]


def test_ticker_isolation(store):
    store.ingest([art("reliance thing", 1)], "RELIANCE.NS")
    store.ingest([art("tcs thing", 1)], "TCS.NS")
    assert [r["title"] for r in store.retrieve("TCS.NS", as_of="2025-03-14")] == ["tcs thing"]


def test_dedupe_by_url_and_by_title(store):
    r1 = store.ingest([art("same", 1, url="https://a.com/x/"), art("same", 1, url="https://A.com/x")], "T.NS")
    assert r1 == {"added": 1, "duplicates": 1}
    r2 = store.ingest([art("same", 1, url="https://a.com/x")], "T.NS")          # across runs
    assert r2["added"] == 0 and r2["duplicates"] == 1
    r3 = store.ingest([art("Same!", 1, url="https://b.com/y")], "T.NS")         # same title+source, new url
    assert r3["added"] == 1   # title+source dedupe is within a batch only (documented in NEWS_SOURCES.md)


def test_since_days_window(store):
    store.ingest([art("very old", 60), art("recent", 2)], "T.NS")
    assert [r["title"] for r in store.retrieve("T.NS", as_of="2025-03-14", since_days=30)] == ["recent"]


def test_semantic_query_still_respects_cutoff(store):
    store.ingest([art("quarterly profit rises", 3), art("quarterly profit leak", -2)], "T.NS")
    rows = store.retrieve("T.NS", as_of="2025-03-14", query="profit", k=5)
    assert [r["title"] for r in rows] == ["quarterly profit rises"]


def test_records_carry_provenance(store):
    store.ingest([art("fields", 1, snippet="a snippet")], "T.NS")
    r = store.retrieve("T.NS", as_of="2025-03-14")[0]
    for k in ("url", "source", "published_at", "retrieved_at", "excerpt", "id", "text"):
        assert r[k]
    assert "a snippet" in r["text"]


def test_articles_without_date_or_title_skipped(store):
    out = store.ingest([{"title": "no date", "url": "u"}, {"published_at": NOW, "url": "v"}], "T.NS")
    assert out["added"] == 0


def test_google_rss_parsing(monkeypatch):
    xml = b"""<?xml version="1.0"?><rss><channel><item><title>Reliance profit up - Mint</title>
    <link>https://news.google.com/rss/articles/abc</link><pubDate>Fri, 01 Mar 2024 08:00:00 GMT</pubDate>
    <description>&lt;a href="x"&gt;Reliance profit up&lt;/a&gt;</description><source url="https://mint.com">Mint</source></item></channel></rss>"""

    class R:
        content = xml
        def raise_for_status(self): pass
    seen = {}
    monkeypatch.setattr(nr, "_http_get", lambda url, params=None: seen.update(params=params) or R())
    got = nr.fetch_google_news("RELIANCE.NS", after="2024-02-20", before="2024-03-08")
    assert got[0]["title"] == "Reliance profit up" and got[0]["source"] == "Mint"
    assert got[0]["published_at"].year == 2024 and got[0]["time_precision"] == "day"
    assert "after:2024-02-20" in seen["params"]["q"] and "before:2024-03-08" in seen["params"]["q"]


def test_refresh_reports_source_failures(store, monkeypatch):
    nr._fetch_memo.clear()
    monkeypatch.setattr(nr, "fetch_google_news", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boom")))
    monkeypatch.setattr(nr, "fetch_yfinance_news", lambda *a, **k: [art("yf item", 0, hours=-1)])
    out = nr.refresh_news(store, "T.NS")
    assert out["added"] == 1 and any("google_news_rss failed" in w for w in out["warnings"])


def test_news_route_filters_by_as_of(client, monkeypatch, tmp_path):
    import app as app_module
    st = nr.NewsStore(tmp_path / "c2", embedding_function=nr.HashEmbedding())
    st.ingest([art("kept", 5), art("future", -3)], "RELIANCE.NS")
    monkeypatch.setattr(app_module, "_news_store", lambda: st)
    b = client.get("/news?ticker=RELIANCE.NS&as_of=2025-03-14&refresh=0").get_json()
    assert [a["title"] for a in b["articles"]] == ["kept"]
    assert b["decisionTimestamp"].startswith("2025-03-14T10:00")


def test_day_precision_items_unavailable_on_their_own_date(store):
    day = {"title": "day stamped", "url": "https://x.com/d", "source": "S", "snippet": "",
           "published_at": datetime(2025, 3, 14, 8, 0, tzinfo=timezone.utc), "time_precision": "day"}
    store.ingest([day], "T.NS")
    assert store.retrieve("T.NS", as_of="2025-03-14") == []          # same day: not provably before close
    assert len(store.retrieve("T.NS", as_of="2025-03-15")) == 1       # next day: available
    assert store.retrieve("T.NS", as_of="2025-03-15")[0]["published_at"].startswith("2025-03-14T08:00")


# ---- non-mocked Chroma (regression: "Embedding function quantlens_hash not found ... in add") -----------------

def test_real_persistent_chroma_ingest_reopen_and_date_filter(tmp_path):
    path = tmp_path / "real_chroma"
    st = nr.NewsStore(path)                       # no embedding passed: the production default path
    r = st.ingest([art("Reliance profit rises on retail", days_ago=1), art("Reliance old story", days_ago=20)],
                  "RELIANCE.NS")
    assert r["added"] == 2
    del st
    st2 = nr.NewsStore(path)                      # reopen the persisted collection and add again
    st2.ingest([art("Reliance new telecom tariff", days_ago=0, hours=-1)], "RELIANCE.NS")
    rows = st2.retrieve("RELIANCE.NS", as_of="2025-03-14", k=10, since_days=7)
    titles = " | ".join(x["text"] for x in rows)
    assert "profit rises" in titles and "telecom tariff" in titles and "old story" not in titles
    assert all(x["published_ts"] <= nr.decision_timestamp("2025-03-14").timestamp() for x in rows)


def test_incompatible_persisted_collection_is_rebuilt(tmp_path):
    import chromadb
    from chromadb.utils.embedding_functions import DefaultEmbeddingFunction
    path = tmp_path / "old_chroma"
    path.mkdir()
    c = chromadb.PersistentClient(path=str(path))
    c.get_or_create_collection(nr.COLLECTION, metadata={"hnsw:space": "cosine"}, embedding_function=DefaultEmbeddingFunction())
    del c
    st = nr.NewsStore(path)                       # different persisted embedding config -> rebuilt, no exception
    st.ingest([art("Reliance rebuilt store works", days_ago=1)], "RELIANCE.NS")
    assert len(st.retrieve("RELIANCE.NS", as_of="2025-03-14", k=5, since_days=7)) == 1
