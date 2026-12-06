import test, { after } from "node:test";
import assert from "node:assert/strict";
import { loadModule, closeLoader } from "./helpers.js";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SAFE, describeError } from "../src/lib/safeError.js";

after(closeLoader);
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("first load: header, assumptions banner, input bar, empty state and footer; nothing from a run", async () => {
  const mod = await loadModule("/src/App.jsx");
  const html = renderToStaticMarkup(React.createElement(mod.default));
  const t = text(html);
  assert.match(t, /QuantLens/);
  assert.ok(!/StockLens/i.test(t));
  assert.match(t, /Theoretical Black-Scholes values · Latest close, not a live quote/);
  assert.match(t, /Enter a ticker and press Analyze/);
  assert.match(t, /For education only\./);
  assert.match(t, /Assumption · sent as 0\.05/);
  assert.ok(!/Confidence outlook|Agent status|Analysis summary/.test(t), "no result sections before the first run");
  assert.ok(!/Analyzing .* elapsed/.test(t), "no progress card before a run");
});

test("failure card shows only the fixed safe wording for each kind of failure", async () => {
  for (const [err, title] of [
    [Object.assign(new Error("No price data found for 'RELIANC.NS'."), { status: 400 }), "We could not find that ticker."],
    [new TypeError("Failed to fetch"), "The analysis service is not responding."],
    [Object.assign(new Error('{"error":"RESOURCE_EXHAUSTED"}'), { status: 502 }), "The analysis service is not responding."],
    [Object.assign(new Error("boom"), { status: 500 }), "That analysis could not be completed."],
  ]) {
    const mod = await loadModule("/src/components/PageParts.jsx");
    const out = text(renderToStaticMarkup(React.createElement(mod.FailureCard, { failure: describeError(err), onRetry() {}, disabled: false })));
    assert.ok(out.includes(title), out);
    assert.match(out, /Retry/);
    for (const bad of ["RELIANC.NS", "RESOURCE_EXHAUSTED", "boom", "Failed to fetch"]) assert.ok(!out.includes(bad));
  }
  assert.equal(Object.keys(SAFE).length, 3);
});

test("progress card names the three stages and the 25 s AI budget", async () => {
  const mod = await loadModule("/src/components/PageParts.jsx");
  const out = text(renderToStaticMarkup(React.createElement(mod.ProgressCard, { ticker: "RELIANCE.NS", since: Date.now(), calc: "done", agents: "run", ai: "wait" })));
  assert.match(out, /Analyzing RELIANCE\.NS · \d+ s elapsed/);
  assert.match(out, /Calculated sections.*Completed/);
  assert.match(out, /Agents.*Running/);
  assert.match(out, /AI interpretation.*Waiting/);
  assert.match(out, /up to 25 s/);
});
