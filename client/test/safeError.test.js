import test from "node:test";
import assert from "node:assert/strict";
import { describeError, SAFE } from "../src/lib/safeError.js";

const RAW = [
  '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"quota https://generativelanguage.googleapis.com/..."}}',
  "No price data found for 'RELIANC.NS'.",
  "TypeError: Failed to fetch at http://localhost:5000/api/stock",
  "ECONNREFUSED 127.0.0.1:5001",
];

test("an error is mapped to one of three fixed messages and its raw text is never returned", () => {
  for (const raw of RAW) for (const status of [undefined, 0, 400, 404, 500, 502, 503]) {
    const e = new Error(raw); if (status !== undefined) e.status = status;
    const out = describeError(e);
    const text = JSON.stringify(out);
    assert.ok(Object.values(SAFE).includes(out));
    for (const bad of ["RESOURCE_EXHAUSTED", "googleapis", "ECONNREFUSED", "localhost", "Failed to fetch", "RELIANC.NS", "TypeError"])
      assert.ok(!text.includes(bad), `${bad} leaked for status ${status}`);
  }
});

test("status decides the message: 400/404 ticker, 5xx or no response service", () => {
  assert.equal(describeError(Object.assign(new Error("x"), { status: 400 })).kind, "ticker");
  assert.equal(describeError(Object.assign(new Error("x"), { status: 404 })).kind, "ticker");
  assert.equal(describeError(Object.assign(new Error("x"), { status: 502 })).kind, "service");
  assert.equal(describeError(new TypeError("Failed to fetch")).kind, "service");
  assert.equal(describeError(Object.assign(new Error("x"), { status: 500 })).kind, "other");
});
