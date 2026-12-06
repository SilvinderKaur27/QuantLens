// Findings come ONLY from validated event records (verbatim excerpt verified).
const { ClaimBuilder, result, failed, skipped, cleanMetrics } = require("../lib/agentResult");
const { userMessage, debugRecord } = require("../lib/llmErrors");
const { extractEvents } = require("../lib/events");

const NAME = "news";
const stance = (s) => (s === "positive" ? "bullish" : s === "negative" ? "bearish" : "neutral");

async function runNewsAgent(input = {}, services = {}) {
  const ticker = typeof input.ticker === "string" ? input.ticker.trim().toUpperCase() : "";
  if (!ticker) return failed(NAME, "A valid ticker symbol is required.");
  try {
    const d = await services.analytics.news(ticker, { asOf: input.asOf, days: input.newsDays || 14, limit: input.newsLimit || 10 });
    const articles = d.articles || [];
    const warnings = [...(d.refresh?.warnings || []), d.note].filter(Boolean);
    if (articles.length === 0) {
      return result(NAME, { status: "completed", ticker, findings: [], claims: [], warnings: [...warnings, "No dated articles were retrieved for this window."],
        metrics: { articlesRetrieved: 0, eventsValidated: 0, eventsUnsupported: 0 }, articles: [], events: [] });
    }
    if (!services.llm || (services.llm.available && !services.llm.available())) {
      return result(NAME, { status: "partial", ticker, findings: [], claims: [], articles,
        warnings: [...warnings, "Event extraction unavailable (no LLM configured); articles retrieved but no events were validated."],
        metrics: { articlesRetrieved: articles.length, eventsValidated: 0, eventsUnsupported: 0 }, events: [] });
    }
    let ex;
    try {
      ex = await extractEvents({ ticker, articles, llm: services.llm });
    } catch (llmError) {
      // Only the LLM step failed: keep the retrieved articles and report a partial result with a safe message.
      return result(NAME, { status: "partial", ticker, findings: [], claims: [], articles, events: [],
        warnings: [...warnings, userMessage(llmError)],
        metrics: { articlesRetrieved: articles.length, eventsValidated: 0, eventsUnsupported: 0 },
        _debug: [debugRecord("newsAgent.extractEvents", llmError)] });
    }
    const c = new ClaimBuilder(NAME);
    for (const ev of ex.validated) {
      c.add(`${ev.event_type.replace("_", " ")} event (${ev.sentiment}): "${ev.excerpt}" (${ev.source || "unknown source"}, ${String(ev.publishedAt).slice(0, 10)}).`,
        [{ type: "article", ref: ev.article_id }], stance(ev.sentiment));
    }
    const count = (k, v) => ex.validated.filter((e) => e[k] === v).length;
    const metrics = cleanMetrics({
      articlesRetrieved: articles.length, eventsValidated: ex.validated.length, eventsUnsupported: ex.unsupported.length,
      positiveEvents: count("sentiment", "positive"), negativeEvents: count("sentiment", "negative"),
      neutralEvents: count("sentiment", "neutral"),
    });
    if (ex.unsupported.length) warnings.push(`${ex.unsupported.length} extracted event(s) excluded: excerpt not verbatim in the article text.`);
    if (!ex.validated.length) warnings.push("No validated company events were found in the retrieved articles.");
    return result(NAME, {
      status: "completed", ticker, findings: c.findings, claims: c.claims, metrics, warnings,
      articles, events: ex.records, llmMeta: ex.meta, source: "analytics /news + event extraction",
    });
  } catch (error) {
    return failed(NAME, error, { ticker });
  }
}

module.exports = { runNewsAgent };
