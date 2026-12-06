import test from "node:test";
import assert from "node:assert/strict";
import { fmt, fmtSigned, fmtPercent, fmtFraction, fmtInt, fmtDate, parseInput, sentAs, MINUS, DASH } from "../src/lib/format.js";

test("one number style: Indian grouping, true minus, fixed decimals", () => {
  assert.equal(fmt(1341.6), "1,341.60");
  assert.equal(fmtInt(15039200), "1,50,39,200");   // matches the design's volume column
  assert.equal(fmt(-0.04), `${MINUS}0.04`);
  assert.equal(fmt(-2.41), `${MINUS}2.41`);
  assert.equal(fmt(138100.5), "1,38,100.50");
});

test("missing or non-numeric values show a dash, never NaN or undefined", () => {
  for (const v of [null, undefined, "", "abc", NaN, Infinity]) assert.equal(fmt(v), DASH);
  assert.equal(fmtPercent(null), DASH);
  assert.equal(fmtSigned(undefined), DASH);
});

test("a value that rounds to zero carries no sign", () => {
  assert.equal(fmt(-0.001), "0.00");
  assert.equal(fmtSigned(-0.001, 2), "0.00");
  assert.equal(fmtSigned(0.0001, 2), "0.00");
});

test("signed, percent and fraction helpers", () => {
  assert.equal(fmtSigned(1.8), "+1.8");
  assert.equal(fmtSigned(-3.1), `${MINUS}3.1`);
  assert.equal(fmtPercent(21.4), "21.4%");
  assert.equal(fmtFraction(0.25033907), "25.0%");
  assert.equal(fmtFraction(-0.049207), `${MINUS}4.9%`);
});

test("dates read 4 Dec 2026 from ISO strings", () => {
  assert.equal(fmtDate("2026-12-04"), "4 Dec 2026");
  assert.equal(fmtDate("2026-12-05T18:16:12+00:00"), "5 Dec 2026");
  assert.equal(fmtDate("not a date"), DASH);
  assert.equal(fmtDate(null), DASH);
});

test("typed input is parsed with commas allowed; invalid input is null", () => {
  assert.equal(parseInput("1,350"), 1350);
  assert.equal(parseInput(" 5.0 "), 5);
  assert.equal(parseInput("x"), null);
  assert.equal(parseInput(""), null);
});

test("the rate hint shows the decimal the API receives (5 -> 0.05)", () => {
  assert.equal(sentAs("5.0"), "0.05");
  assert.equal(sentAs("6.5"), "0.065");
  assert.equal(sentAs("abc"), null);
});
