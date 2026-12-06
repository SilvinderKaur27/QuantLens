"""News ingestion and point-in-time retrieval (ChromaDB).

Sources (see docs/NEWS_SOURCES.md): Google News RSS (supports after:/before:
date operators, headline + snippet only) and yfinance Ticker.news (recent
items only). Stored text is title + snippet; full article bodies are NOT
fetched, so evidence excerpts can only come from those fields.

Leakage rule: retrieve() never returns an article with published_at after the
decision timestamp. A bare date as_of means the NSE close of that day
(15:30 IST = 10:00 UTC).
"""
import hashlib
import os
import html
import re
import threading
import time
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit

import requests

DB_PATH = Path(__file__).parent / "data" / "news_chroma"
COLLECTION = "news"
USER_AGENT = "Mozilla/5.0 (QuantLens research; educational)"

COMPANY_NAMES = {
    "RELIANCE.NS": "Reliance Industries", "TCS.NS": "Tata Consultancy Services",
    "INFY.NS": "Infosys", "HDFCBANK.NS": "HDFC Bank", "ICICIBANK.NS": "ICICI Bank",
    "SBIN.NS": "State Bank of India", "ITC.NS": "ITC Ltd", "LT.NS": "Larsen & Toubro",
    "BHARTIARTL.NS": "Bharti Airtel", "^NSEI": "Nifty 50",
}

_store_lock = threading.Lock()
_stores = {}


def decision_timestamp(as_of):
    """date / 'YYYY-MM-DD' -> NSE close that day (UTC). datetime/ISO with time kept as is."""
    if as_of is None:
        return datetime.now(timezone.utc)
    if isinstance(as_of, datetime):
        return as_of if as_of.tzinfo else as_of.replace(tzinfo=timezone.utc)
    if isinstance(as_of, date):
        return datetime(as_of.year, as_of.month, as_of.day, 10, 0, tzinfo=timezone.utc)
    text = str(as_of).strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        d = date.fromisoformat(text)
        return datetime(d.year, d.month, d.day, 10, 0, tzinfo=timezone.utc)
    dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def canonical_url(url):
    p = urlsplit((url or "").strip())
    return urlunsplit((p.scheme.lower(), p.netloc.lower(), p.path.rstrip("/"), "", ""))


def article_id(article):
    key = canonical_url(article.get("url", ""))
    if not key:
        key = "|".join([_norm(article.get("title", "")), _norm(article.get("source", ""))])
    return hashlib.sha1(key.encode("utf-8")).hexdigest()[:20]


def _norm(text):
    return re.sub(r"\W+", " ", (text or "").lower()).strip()


def _strip_html(text):
    return html.unescape(re.sub(r"<[^>]+>", " ", text or "")).replace("\xa0", " ").strip()


def article_text(a):
    parts = [a.get("title", "").strip()]
    snippet = (a.get("snippet") or "").strip()
    if snippet and _norm(snippet) != _norm(a.get("title", "")):
        parts.append(snippet)
    return ". ".join(p for p in parts if p)


def _hash_embedding(texts, dim=64):
    """Deterministic fallback embedding (bag of hashed tokens) for offline tests."""
    import numpy as np
    out = []
    for t in texts:
        v = np.zeros(dim)
        for tok in _norm(t).split():
            v[int(hashlib.md5(tok.encode()).hexdigest(), 16) % dim] += 1.0
        n = np.linalg.norm(v)
        out.append((v / n if n else v).tolist())
    return out


try:  # lets Chroma rebuild this function from a persisted collection config
    from chromadb.utils.embedding_functions import register_embedding_function as _register_ef
except Exception:  # pragma: no cover - older chromadb
    def _register_ef(cls):
        return cls


@_register_ef
class HashEmbedding:
    """Chroma-compatible embedding function with no model download."""
    def __init__(self, input=None, **_):
        pass

    def __call__(self, input):
        return _hash_embedding(list(input))

    @staticmethod
    def name():
        return "quantlens_hash"

    def get_config(self):
        return {}

    @staticmethod
    def build_from_config(config):
        return HashEmbedding()

    def embed_query(self, input):
        return self.__call__(input)

    def is_legacy(self):
        return False

    def default_space(self):
        return "cosine"

    def supported_spaces(self):
        return ["cosine", "l2", "ip"]


def resolve_embedding():
    """The one embedding function used everywhere. Default: the deterministic hashed bag-of-tokens function
    (no download, stable across runs). QUANTLENS_EMBEDDING=minilm opts in to Chroma's all-MiniLM-L6-v2 (ONNX,
    downloads ~80 MB on first use; not verified live in this project)."""
    if os.environ.get("QUANTLENS_EMBEDDING", "hash").lower() == "minilm":
        from chromadb.utils.embedding_functions import DefaultEmbeddingFunction
        return DefaultEmbeddingFunction()
    return HashEmbedding()


class NewsStore:
    """Always opens the collection with an explicit embedding function (default: resolve_embedding()).
    A persisted collection created with a different embedding configuration is deleted and recreated; the
    store is regenerable from the news sources and nothing else is touched."""

    def __init__(self, path=DB_PATH, embedding_function=None):
        import chromadb
        Path(path).mkdir(parents=True, exist_ok=True)
        self.client = chromadb.PersistentClient(path=str(path))
        ef = embedding_function if embedding_function is not None else resolve_embedding()
        meta = {"hnsw:space": "cosine"}
        try:
            self.col = self.client.get_or_create_collection(COLLECTION, metadata=meta, embedding_function=ef)
            self.col.configuration  # resolves the persisted embedding config; raises if it cannot be rebuilt
        except Exception:
            try:
                self.client.delete_collection(COLLECTION)
            except Exception:
                pass
            self.col = self.client.get_or_create_collection(COLLECTION, metadata=meta, embedding_function=ef)

    def ingest(self, articles, ticker, retrieved_at=None):
        retrieved_at = retrieved_at or datetime.now(timezone.utc)
        ids, docs, metas, seen_title = [], [], [], set()
        added = dups = 0
        for a in articles:
            pub = a.get("published_at")
            if not pub or not a.get("title"):
                continue
            pub_dt = pub if isinstance(pub, datetime) else datetime.fromisoformat(str(pub).replace("Z", "+00:00"))
            if pub_dt.tzinfo is None:
                pub_dt = pub_dt.replace(tzinfo=timezone.utc)
            # Day-precision items (Google RSS historical results are stamped 08:00:00 GMT) cannot
            # be shown to precede a same-day decision, so they become available at the END of
            # their date. published_at keeps the source value; published_ts is availability time.
            day_precision = bool(a.get("time_precision") == "day")
            avail_ts = int(datetime(pub_dt.year, pub_dt.month, pub_dt.day, 23, 59, 59,
                                    tzinfo=timezone.utc).timestamp()) if day_precision else int(pub_dt.timestamp())
            aid = f"{ticker}:{article_id(a)}"
            tkey = (ticker, _norm(a["title"]), _norm(a.get("source", "")))
            if aid in ids or tkey in seen_title:
                dups += 1
                continue
            seen_title.add(tkey)
            text = article_text(a)
            ids.append(aid)
            docs.append(text)
            metas.append({"ticker": ticker, "url": a.get("url", ""), "source": a.get("source", ""),
                          "title": a["title"], "published_at": pub_dt.isoformat(),
                          "published_ts": avail_ts, "time_precision": "day" if day_precision else "exact",
                          "retrieved_at": retrieved_at.isoformat(), "provider": a.get("provider", ""),
                          "excerpt": text[:300]})
        if ids:
            existing = set(self.col.get(ids=ids)["ids"])
            keep = [i for i, x in enumerate(ids) if x not in existing]
            dups += len(ids) - len(keep)
            if keep:
                self.col.add(ids=[ids[i] for i in keep], documents=[docs[i] for i in keep],
                             metadatas=[metas[i] for i in keep])
            added = len(keep)
        return {"added": added, "duplicates": dups}

    def retrieve(self, ticker, as_of=None, query=None, k=10, since_days=30):
        cutoff = decision_timestamp(as_of)
        floor = cutoff - timedelta(days=since_days)
        where = {"$and": [{"ticker": ticker},
                          {"published_ts": {"$lte": int(cutoff.timestamp())}},
                          {"published_ts": {"$gte": int(floor.timestamp())}}]}
        if query:
            res = self.col.query(query_texts=[query], n_results=k, where=where)
            ids, docs, metas = res["ids"][0], res["documents"][0], res["metadatas"][0]
        else:
            res = self.col.get(where=where)
            ids, docs, metas = res["ids"], res["documents"], res["metadatas"]
        rows = [{"id": i, "text": d, **m} for i, d, m in zip(ids, docs, metas)]
        rows.sort(key=lambda r: r["published_ts"], reverse=True)
        rows = rows[:k]
        # defensive second check: the filter is the control, this is the assertion
        assert all(r["published_ts"] <= cutoff.timestamp() for r in rows)
        return rows


def get_store(path=DB_PATH, embedding_function=None):
    key = str(path)
    with _store_lock:
        if key not in _stores:
            _stores[key] = NewsStore(path, embedding_function)
        return _stores[key]


# ---- fetchers -------------------------------------------------------------

def _http_get(url, params=None):
    return requests.get(url, params=params, timeout=20, headers={"User-Agent": USER_AGENT})


def search_name(ticker):
    ticker = ticker.upper()
    return COMPANY_NAMES.get(ticker) or re.sub(r"\.(NS|BO)$", "", ticker)


def fetch_google_news(ticker, after=None, before=None, limit=40):
    """Google News RSS. ``after``/``before`` are dates (exclusive/inclusive per Google)."""
    import feedparser
    q = f'"{search_name(ticker)}" (stock OR shares OR results OR earnings)'
    if after:
        q += f" after:{after}"
    if before:
        q += f" before:{before}"
    r = _http_get("https://news.google.com/rss/search",
                  {"q": q, "hl": "en-IN", "gl": "IN", "ceid": "IN:en"})
    r.raise_for_status()
    out = []
    for e in feedparser.parse(r.content).entries[:limit]:
        try:
            pub = parsedate_to_datetime(e.get("published"))
        except (TypeError, ValueError):
            continue
        src = (e.get("source") or {}).get("title", "")
        title = _strip_html(e.get("title", ""))
        if src and title.endswith(f" - {src}"):
            title = title[: -len(src) - 3]
        pub = pub.astimezone(timezone.utc)
        precision = "day" if (pub.hour, pub.minute, pub.second) == (8, 0, 0) else "exact"
        out.append({"title": title, "url": e.get("link", ""), "source": src,
                    "snippet": _strip_html(e.get("summary", "")), "published_at": pub,
                    "provider": "google_news_rss", "time_precision": precision})
    return out


def fetch_yfinance_news(ticker):
    import yfinance as yf
    out = []
    for item in (yf.Ticker(ticker).news or []):
        c = item.get("content") or item
        pub = c.get("pubDate") or c.get("displayTime")
        url = ((c.get("canonicalUrl") or {}).get("url")) or ((c.get("clickThroughUrl") or {}).get("url")) or ""
        if not (pub and c.get("title")):
            continue
        out.append({"title": c["title"], "url": url, "source": (c.get("provider") or {}).get("displayName", ""),
                    "snippet": c.get("summary") or c.get("description") or "",
                    "published_at": datetime.fromisoformat(pub.replace("Z", "+00:00")),
                    "provider": "yfinance"})
    return out


_fetch_memo = {}


def refresh_news(store, ticker, as_of=None, window_days=14, ttl=600):
    """Fetch sources for the window ending at ``as_of`` and ingest. Memoised briefly."""
    key = (ticker, str(as_of))
    now = time.time()
    if key in _fetch_memo and now - _fetch_memo[key] < ttl:
        return {"skipped": "recent fetch"}
    cutoff = decision_timestamp(as_of)
    after = (cutoff - timedelta(days=window_days)).date().isoformat()
    before = (cutoff + timedelta(days=1)).date().isoformat()   # Google's 'before' is exclusive
    warnings, articles = [], []
    try:
        articles += fetch_google_news(ticker, after, before)
    except Exception as e:            # never silent
        warnings.append(f"google_news_rss failed: {type(e).__name__}: {e}")
    if as_of is None:
        try:
            articles += fetch_yfinance_news(ticker)
        except Exception as e:
            warnings.append(f"yfinance news failed: {type(e).__name__}: {e}")
    result = store.ingest(articles, ticker)
    _fetch_memo[key] = now
    return {**result, "fetched": len(articles), "warnings": warnings}
