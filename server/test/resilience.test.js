const test = require("node:test");
const assert = require("node:assert/strict");
const { retry, withTimeout, isTransient, TimeoutError } = require("../lib/resilience");
const { createAnalyticsClient } = require("../lib/analytics");

const noSleep = async () => {};

test("retry: succeeds after transient failures with exponential delays", async () => {
  let n = 0; const delays = [];
  const r = await retry(async () => { if (++n < 3) throw Object.assign(new Error("x"), { status: 503 }); return "ok"; },
    { retries: 3, baseMs: 100, factor: 2, sleepFn: async (d) => delays.push(d), shouldRetry: isTransient });
  assert.equal(r, "ok"); assert.equal(n, 3); assert.deepEqual(delays, [100, 200]);
});

test("retry: bounded - gives up after retries+1 attempts and rethrows", async () => {
  let n = 0;
  await assert.rejects(retry(async () => { n++; throw Object.assign(new Error("down"), { status: 503 }); }, { retries: 2, sleepFn: noSleep, shouldRetry: isTransient }), /down/);
  assert.equal(n, 3);
});

test("retry: 4xx is not retried", async () => {
  let n = 0;
  await assert.rejects(retry(async () => { n++; throw Object.assign(new Error("bad"), { status: 400 }); }, { retries: 3, sleepFn: noSleep, shouldRetry: isTransient }));
  assert.equal(n, 1);
});

test("retry: delay is capped at maxMs", async () => {
  const delays = [];
  await assert.rejects(retry(async () => { throw new Error("x"); }, { retries: 4, baseMs: 1000, factor: 10, maxMs: 2500, sleepFn: async (d) => delays.push(d) }));
  assert.ok(delays.every((d) => d <= 2500));
});

test("withTimeout rejects with TimeoutError and clears the timer on success", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 20, "slow"), (e) => e instanceof TimeoutError && /slow/.test(e.message));
  assert.equal(await withTimeout(Promise.resolve(7), 1000), 7);
});

test("analytics client: retries 503 then succeeds; surfaces 400 error body without retry", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls < 3) return { ok: false, status: 503, json: async () => ({ error: "busy" }) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  const c = createAnalyticsClient({ baseUrl: "http://x", fetchImpl, retry: { baseMs: 1, maxMs: 2 } });
  assert.deepEqual(await c.get("/health"), { ok: true });
  assert.equal(calls, 3);

  let c2 = 0;
  const bad = createAnalyticsClient({ baseUrl: "http://x", retry: { baseMs: 1 },
    fetchImpl: async () => { c2++; return { ok: false, status: 400, json: async () => ({ error: "No price data found" }) }; } });
  await assert.rejects(bad.trend("NOPE"), (e) => e.status === 400 && /No price data/.test(e.message));
  assert.equal(c2, 1);
});

test("analytics client: network failure becomes a 503 AnalyticsError (no silent failure)", async () => {
  const c = createAnalyticsClient({ baseUrl: "http://x", retry: { retries: 1, baseMs: 1 }, fetchImpl: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(c.trend("X"), (e) => e.status === 503 && /unreachable/.test(e.message));
});

test("analytics client builds query strings and omits empty params", async () => {
  let url;
  const c = createAnalyticsClient({ baseUrl: "http://x:1", fetchImpl: async (u) => { url = u; return { ok: true, status: 200, json: async () => ({}) }; } });
  await c.options({ ticker: "A.NS", strike: 10, days: 5, rate: 0.05, volatility: undefined, asOf: "2025-01-02" });
  assert.equal(url, "http://x:1/options?ticker=A.NS&strike=10&days=5&rate=0.05&as_of=2025-01-02");
});
