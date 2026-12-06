import test, { after } from "node:test";
import assert from "node:assert/strict";
import { render, fixture, closeLoader } from "./helpers.js";
import { agentRows, summaryRows, newsView, summaryMode } from "../src/lib/agentsModel.js";
import { scrub, SCRUBBED } from "../src/lib/safeError.js";

after(closeLoader);
const run = () => structuredClone(fixture("agents_run.json"));   // real /api/agents/run response
const explainFallback = () => fixture("explain.json").explanation; // real /api/explain, mode "fallback" (no key)
const RAW = '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"quota exceeded https://generativelanguage.googleapis.com/v1"}}';

test("fixture is what the server really returns: fallback mode with no key", () => {
  assert.equal(explainFallback().mode, "fallback");
});

test("summary badge follows synthesis.mode: fallback shows Rule-based, never AI interpretation", async () => {
  const html = await render("/src/components/AnalysisSummary.jsx", { agentResults: run(), explanation: explainFallback(), aiLoading: false, aiFailed: false });
  assert.match(html, /Rule-based summary/);
  assert.match(html, /Numbers verified: not applicable, no AI text/);
  assert.ok(!/AI interpretation/.test(html), "heading/badge must not say AI interpretation in fallback");
  assert.ok(!/every figure matches/.test(html));
  assert.match(html, /The AI step was not available; a rule-based summary is shown\./);
});

test("summary badge for mode llm shows the AI badge and the verified chip", async () => {
  // mode is the only field the badge reads; summary/outlook text here is a stand-in for model output
  const explanation = { mode: "llm", summary: "Stand-in AI overview.", outlook: "Stand-in AI limitation." };
  const html = await render("/src/components/AnalysisSummary.jsx", { agentResults: run(), explanation, aiLoading: false, aiFailed: false });
  assert.match(html, /AI interpretation · Gemini, validated/);
  assert.match(html, /Numbers verified: every figure matches the calculated values/);
  assert.match(html, /Python calculated\. The AI only explains\./);
  assert.match(html, /Stand-in AI overview\./);
  assert.ok(!/Rule-based summary/.test(html));
});

test("summary states: pending while the request runs, fallback when the request failed", async () => {
  assert.equal(summaryMode({ loading: true, failed: false, explanation: null }), "pending");
  assert.equal(summaryMode({ loading: false, failed: true, explanation: null }), "fallback");
  assert.equal(summaryMode({ loading: false, failed: false, explanation: null }), "none");
  const pending = await render("/src/components/AnalysisSummary.jsx", { agentResults: run(), explanation: null, aiLoading: true, aiFailed: false });
  assert.match(pending, /Writing the AI interpretation/);
  assert.ok(!/Rule-based summary/.test(pending) && !/Numbers verified/.test(pending));
  const failed = await render("/src/components/AnalysisSummary.jsx", { agentResults: run(), explanation: null, aiLoading: false, aiFailed: true });
  assert.match(failed, /Rule-based summary/);
});

test("structured summary has one row per topic, numbers in the one style, nothing invented", () => {
  const rows = summaryRows(run());
  assert.deepEqual(rows.map((r) => r.title), ["Trend and momentum", "Options", "Scenarios", "Market risk", "Fundamentals", "News"]);
  const text = rows.map((r) => r.text).join(" ");
  assert.match(text, /\u22127\.59/);                    // true minus sign
  assert.match(text, /1,341\.60|1,387\.03/);            // Indian grouping with 2 dp
  assert.ok(!/\d{4,}\.\d{3,}/.test(text), "no unformatted long decimals");
  assert.ok(!/NaN|undefined|null/.test(text));
});

test("agent rows: six agents in order, collapsed by default, with counts", async () => {
  const rows = agentRows(run());
  assert.deepEqual(rows.map((r) => r.id), ["technical", "options", "riskScenario", "marketRisk", "fundamental", "news"]);
  assert.equal(rows[5].status.text, "Partial");
  const html = await render("/src/components/AgentStatus.jsx", { agentResults: run(), loading: false, failed: false });
  assert.equal((html.match(/<details class="agent"/g) || []).length, 6);
  assert.ok(!/<details[^>]* open/.test(html), "details collapsed by default");
  assert.match(html, /8 findings · 0 warnings/);
  assert.match(html, /Completed/);
  assert.ok(!/synthesis/i.test(html), "the legacy synthesis entry is not an agent row");
});

test("news: partial state keeps the articles and says event checking was skipped", async () => {
  const agent = run().agents.find((a) => a.agentName === "news");
  const v = newsView(agent);
  assert.equal(v.partial, true);
  assert.equal(v.articles.length, 10);
  const html = await render("/src/components/NewsSection.jsx", { agent, loading: false });
  assert.match(html, /News analytics is unavailable\./);
  assert.match(html, /Event checking was skipped/);
  assert.equal((html.match(/class="art-n"/g) || []).length, 10);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /5 Dec 2026/);
  assert.ok(!/Validated events/.test(html));
});

test("news: a completed run lists validated events with their evidence text", async () => {
  const agent = run().agents.find((a) => a.agentName === "news");
  const done = { ...agent, status: "completed", metrics: { articlesRetrieved: 10, eventsValidated: 1, eventsUnsupported: 1 },
    events: [ // shape from server/lib/events.js; text is a stand-in
      { reviewStatus: "auto_verified", event_type: "results_date", sentiment: "neutral", excerpt: "Stand-in evidence sentence.", source: "Wire" },
      { reviewStatus: "unsupported", event_type: "guidance", excerpt: "Unsupported stand-in sentence." }] };
  const html = await render("/src/components/NewsSection.jsx", { agent: done, loading: false });
  assert.match(html, /Validated events/);
  assert.match(html, /Results date/);
  assert.match(html, /Evidence: \u201CStand-in evidence sentence\.\u201D/);
  assert.ok(!/Unsupported stand-in sentence/.test(html), "unsupported events are not shown as fact");
  assert.ok(!/News analytics is unavailable/.test(html));
});

test("news: unsafe article links are not rendered as links", () => {
  const agent = { status: "partial", metrics: {}, articles: [{ title: "T", url: "javascript:alert(1)", source: "S", published_at: "2026-12-04" }] };
  assert.equal(newsView(agent).articles[0].url, null);
});

test("no raw error text reaches the page from agent warnings, findings or news warnings", async () => {
  const r = run();
  for (const a of r.agents) { a.warnings = [RAW, ...(a.warnings || [])]; a.findings = [...(a.findings || []), RAW]; }
  const bad = ["RESOURCE_EXHAUSTED", "googleapis", "generativelanguage", '"error"', "429"];
  const pages = [
    await render("/src/components/AgentStatus.jsx", { agentResults: r, loading: false, failed: false }),
    await render("/src/components/AnalysisSummary.jsx", { agentResults: r, explanation: explainFallback(), aiLoading: false, aiFailed: false }),
    await render("/src/components/NewsSection.jsx", { agent: r.agents.find((a) => a.agentName === "news"), loading: false }),
  ];
  for (const html of pages) for (const b of bad) assert.ok(!html.includes(b), `${b} leaked`);
  assert.match(pages[0], new RegExp(SCRUBBED));
  assert.equal(scrub(RAW), SCRUBBED);
  assert.equal(scrub("Latest available closing price; not necessarily a live quote."), "Latest available closing price; not necessarily a live quote.");
});

test("a failed agents request shows a calm local message, not an error string", async () => {
  const html = await render("/src/components/AgentStatus.jsx", { agentResults: null, loading: false, failed: true });
  assert.match(html, /The agent analysis could not be completed\./);
});
