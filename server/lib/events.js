// Event extraction with programmatic verification: an event is kept only if its
// excerpt is a verbatim substring of the article text it cites.
const prompts = require("../prompts/events");

const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();

function verifyEvent(ev, articleById) {
  const art = articleById.get(ev.article_id);
  if (!art) return { ...ev, reviewStatus: "unsupported", reason: "unknown article_id" };
  const excerpt = norm(ev.excerpt);
  if (!excerpt) return { ...ev, reviewStatus: "unsupported", reason: "empty excerpt" };
  if (!norm(art.text).includes(excerpt)) {
    return { ...ev, reviewStatus: "unsupported", reason: "excerpt is not a verbatim substring of the article text" };
  }
  return {
    ...ev, excerpt, reviewStatus: "auto_verified", reason: null,
    url: art.url, source: art.source, publishedAt: art.published_at, title: art.title,
  };
}

/** extractEvents({ticker, articles, llm}) -> {records, validated, unsupported, meta[]} */
async function extractEvents({ ticker, articles, llm, batchSize = 8 }) {
  const articleById = new Map(articles.map((a) => [a.id, a]));
  const records = [];
  const meta = [];
  for (let i = 0; i < articles.length; i += batchSize) {
    const batch = articles.slice(i, i + batchSize);
    const { json, meta: m } = await llm.generateJson({
      name: "event_extraction", promptVersion: prompts.VERSION, system: prompts.system,
      user: prompts.buildUser({ ticker, articles: batch }), schema: prompts.schema, temperature: 0,
    });
    meta.push(m);
    const allowed = new Set(batch.map((a) => a.id));
    for (const ev of json.events || []) {
      // an event may only cite an article that was in this batch
      records.push(allowed.has(ev.article_id) ? verifyEvent(ev, articleById)
        : { ...ev, reviewStatus: "unsupported", reason: "article not in this batch" });
    }
  }
  return {
    records,
    validated: records.filter((r) => r.reviewStatus === "auto_verified"),
    unsupported: records.filter((r) => r.reviewStatus !== "auto_verified"),
    meta,
  };
}

module.exports = { extractEvents, verifyEvent };
