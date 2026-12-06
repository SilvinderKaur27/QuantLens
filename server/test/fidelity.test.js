const test = require("node:test");
const assert = require("node:assert/strict");
const { checkFidelity, extractNumbers } = require("../lib/fidelity");

const input = { rsi: 71.34, price: 1563.17, ratio: 0.125, beta: 1.2, text: "RSI is 71.34, above 70." };

test("accepts numbers that appear in inputs at the narrative's rounding", () => {
  for (const s of ["RSI is 71.3.", "RSI 71.34", "Price near 1,563 and 1563.2", "12.5% above", "beta 1.2", "RSI above 70"]) {
    assert.ok(checkFidelity(s, input).ok, s);
  }
});

test("rejects invented numbers", () => {
  const r = checkFidelity("Target price 1700 and RSI 85.2", input);
  assert.equal(r.ok, false);
  assert.deepEqual(r.unsupported.map((u) => u.token), ["1700", "85.2"]);
});

test("ignores dates, identifiers like SMA50/RSI14, and 0/1", () => {
  assert.ok(checkFidelity("As of 2025-03-14 the SMA50 and RSI14 agree; 1 conflict, 0 failures.", { x: 0.5 }).ok);
  assert.deepEqual(extractNumbers("SMA50 on 2025-03-14 is 7.5").map((n) => n.value), [7.5]);
});

test("negative numbers and unicode minus", () => {
  assert.ok(checkFidelity("change of -3.2 and −3.2", { c: -3.2 }).ok);
  assert.equal(checkFidelity("change of -3.9", { c: -3.2 }).ok, false);
});

test("nested arrays/objects and array lengths count as inputs", () => {
  assert.ok(checkFidelity("5 scenarios and 2.5 ratio", { s: [1, 2, 3, 4, 5], deep: { a: [{ r: 2.5 }] } }).ok);
});

test("finer precision than the source is not accepted", () => {
  assert.equal(checkFidelity("RSI 71.3456", { rsi: 71.34 }).ok, false);
});

test("long float copies match relatively (e.g. 0.24141125000000002)", () => {
  assert.ok(checkFidelity("threshold of 0.24141125000000002", { thr: 0.24141125000000002 }).ok);
  assert.equal(checkFidelity("threshold of 0.24141125000000009", { thr: 0.3 }).ok, false);
});
