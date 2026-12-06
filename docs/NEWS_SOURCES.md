# News sources: what actually works for Indian equities

Probed on 2026-12-06 from this machine with `requests`/`feedparser`/`yfinance`
(probe outputs summarised below; nothing here is copied from vendor docs).

| Source | Works? | Dated? | Historical? | Body text | Verdict |
|---|---|---|---|---|---|
| Google News RSS (`news.google.com/rss/search`, `after:`/`before:` operators) | Yes, no key | Yes, but **day precision only** for older items (all stamped `08:00:00 GMT`) | Partly: a one-week window in March 2024 returned 35 items for RELIANCE.NS | Headline + a snippet that is usually the headline again; link is a Google redirect | **Used** |
| `yfinance.Ticker.news` | Yes | Yes (ISO, exact) | **No**: about the 10 most recent items only | Title + short summary | **Used (forward / live only)** |
| GDELT DOC 2.0 API | Intermittent | Yes | Nominally yes | Titles only | **Not used**: HTTP 429 at more than 1 request / 5 s, and a later query returned a non-JSON body; too unreliable to build on |
| NSE/BSE corporate announcements, publisher archives | Not tested | - | - | - | Out of scope: require scraping sites that restrict it; no stable free API |

## What this means for the research design

* **Historical dated news exists only at headline level, day precision, with
  unknown completeness.** Google's ranking is not a point-in-time archive:
  what is returned today for a past window may differ from what existed then
  (survivorship / re-indexing), and relevance is noisy (a March 2024 query
  returned astrology-style stories mentioning the Ambani family).
* To stay leak-free, day-precision items are treated as available only at the
  **end of their date** (`published_ts` = 23:59:59 UTC). A decision on date `t`
  therefore sees such items only from `t+1`. Items with exact timestamps are
  compared to the decision cut-off, which for a bare date is the NSE close
  (15:30 IST = 10:00 UTC).
* **Full article text is not retrieved.** Event extraction works on
  `title + snippet`; the verbatim-excerpt check is against that text only.
* Because of the above, the historical backtest does **not** include news
  systems (S2, full S3, S4-A). They are evaluated only in the **forward test**,
  where articles are retrieved and timestamped before outcomes exist.
  A headline-level historical news experiment is possible with this retrieval
  code but would be a weaker, separately-labelled study; it has not been run.

## Coverage limits to quote

* Large caps in the universe have steady coverage; smaller names may return
  nothing and the agent then reports "no recent articles" rather than a score.
* `as_of` retrieval filters on `published_ts <= decision timestamp`
  (`analytics/tests/test_news.py` checks this, including the day-precision case).
* Embeddings: ChromaDB default all-MiniLM-L6-v2 (ONNX) for semantic queries;
  the first use downloads the model. Tests use a hash embedding instead.
