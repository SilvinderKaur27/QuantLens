// Evidence page view model. Every value comes from results/ via the existing /api/backtest/summary
// and /api/calibration responses, plus the protocol snapshot (src/data/protocol.json). Nothing here
// is typed by hand except plain-language wording; wording that states a result is chosen from the data.
import { fmt, fmtSigned, fmtFraction, fmtInt, fmtDate, DP, DASH } from "./format.js";
import { scrub } from "./safeError.js";

const score = (v) => fmt(v, DP.score);
const pts = (v) => `${fmtSigned(v * 100, DP.points)} pts`;
const yearSpan = (a, b) => {
  const y1 = a.slice(0, 4), y2 = b.slice(0, 4);
  return y1 === y2 ? y1 : `${y1}\u2013${y2.slice(2)}`;
};

function diff(paired, key) {
  const a = paired?.[key]?.accuracy;
  if (!a) return null;
  return { delta: a.delta, lo: a.ci_low, hi: a.ci_high, n: a.n,
    text: pts(a.delta), ci: `CI ${fmtSigned(a.ci_low * 100)} to ${fmtSigned(a.ci_high * 100)}` };
}

export function protocolView(protocol, summary) {
  const sp = protocol.splits;
  const test = summary?.splits?.test?.systems || {};
  const sub = test.S1?.n_cases ?? protocol.llmSubsample?.size;
  return {
    tiles: [
      { key: "dev", label: "Development", years: yearSpan(sp.dev.start, sp.dev.end), note: "Used to build", flex: 2 },
      { key: "val", label: "Validation", years: yearSpan(sp.val.start, sp.val.end), note: "Used to check", flex: 1 },
      { key: "test", label: "Test", years: yearSpan(sp.test.start, sp.test.end), note: "Held out. Read the note below.", flex: 1 },
    ],
    stocks: fmtInt(protocol.tickers.length),
    subsample: fmtInt(sub),
    subsampleNote: `Fixed sample, seed ${protocol.llmSubsample?.seed}`,
    frozen: `Protocol frozen ${fmtDate(protocol.frozenAt)}. ${protocol.statement}`,
    contamination: protocol.contaminationNote,
  };
}

export function resultRows(summary) {
  const test = summary?.splits?.test;
  if (!test) return [];
  const s = test.systems, p = test.paired;
  const acc = (k) => s[k]?.accuracy;
  const row = (id, comparison, d) => ({
    id, score: acc(id === "S0" ? "S0 (matched subsample)" : id) === undefined ? null : score(acc(id === "S0" ? "S0 (matched subsample)" : id)),
    comparison, diff: d,
  });
  const partial = s["S4-B"] && s["S3q"] && s["S4-B"].n_cases < s["S3q"].n_cases;
  return [
    row("S0", "Matched to the S1 cases", null),
    row("S0m", s.S0m ? `Momentum rule, full test set, n = ${fmtInt(s.S0m.n_cases)}` : "Not run", null),
    row("S1", `vs matched S0 ${score(acc("S0 (matched subsample)"))}`, diff(p, "S0->S1")),
    row("S3q", `vs S1 ${score(acc("S1"))}`, diff(p, "S1->S3q")),
    row("S4-B", s["S4-B"] ? `vs S3q \u00B7 n = ${fmtInt(s["S4-B"].n_cases)}${partial ? ", partial run" : ""}` : "Not run", diff(p, "S3q->S4-B")),
    ...(s["S4-C"] ? [row("S4-C", `vs S3q \u00B7 n = ${fmtInt(s["S4-C"].n_cases)}`, diff(p, "S3q->S4-C"))] : []),
  ];
}

export function diffChart(summary) {
  const d = diff(summary?.splits?.test?.paired, "S0->S1");
  if (!d) return null;
  const lo = Math.min(-5, Math.floor((d.lo * 100) / 5) * 5), hi = Math.max(20, Math.ceil((d.hi * 100) / 5) * 5);
  const W = { left: 60, right: 500 };
  const X = (v) => W.left + ((v - lo) / (hi - lo)) * (W.right - W.left);
  const ticks = [];
  for (let v = lo; v <= hi; v += 5) ticks.push({ x: X(v), label: v === 0 ? "0" : fmtSigned(v, 0) });
  return {
    label: "S1 \u2212 S0", ticks, zeroX: X(0),
    x: X(d.delta * 100), xLo: X(d.lo * 100), xHi: X(d.hi * 100), value: fmtSigned(d.delta * 100, DP.points),
    n: d.n,
  };
}

export function validationNote(summary) {
  const t = diff(summary?.splits?.test?.paired, "S0->S1"), v = diff(summary?.splits?.val?.paired, "S0->S1");
  if (!t || !v) return null;
  const reverses = Math.sign(t.delta) !== Math.sign(v.delta);
  return {
    reverses,
    headline: reverses ? "The validation split reverses this result." : "The validation split points the same way.",
    detail: `Validation, n = ${fmtInt(v.n)}: ${v.text} (${v.ci}).`,
  };
}

export function findings(summary, calibration) {
  const out = [];
  const test = summary?.splits?.test?.systems || {};
  const llm = ["S1", "S3q"].filter((k) => test[k]?.brier_direction !== undefined);
  if (llm.length) {
    const worse = llm.some((k) => test[k].brier_direction > test[k].brier_direction_base_rate);
    const nums = llm.map((k) => `${k} ${fmt(test[k].brier_direction, 3)} (base rate ${fmt(test[k].brier_direction_base_rate, 3)})`).join("; ");
    out.push({ key: "llm-prob",
      title: worse ? "LLM-stated probabilities were worse than the base rate" : "LLM-stated probabilities were no worse than the base rate",
      body: `Direction Brier score on the test subsample, lower is better: ${nums}. ${worse ? "So the system does not present any model-written probability." : ""}`.trim() });
  }
  const held = ["val", "test"].map((k) => [k, calibration?.results?.[k]]).filter(([, r]) => r);
  if (held.length) {
    const failed = held.some(([, r]) => !r.beats_base_rate);
    const nums = held.map(([k, r]) => `${k === "val" ? "validation" : "test"} ${fmt(r.brier_calibrated, DP.brier)} (base rate ${fmt(r.brier_base_rate, DP.brier)})`).join(", ");
    out.push({ key: "alignment",
      title: failed ? "The alignment score did not beat the base rate" : "The alignment score beat the base rate",
      body: `Calibrated Brier score, lower is better: ${nums}. ${failed ? "So no probability is shown. The score is labelled as an indicator alignment heuristic." : ""}`.trim() });
  }
  const fid = ["S1", "S3q"].filter((k) => test[k]?.fidelity_error_rate !== undefined && test[k].fidelity_error_rate !== null);
  if (fid.length) {
    out.push({ key: "fidelity",
      title: `Numerical-fidelity errors: ${fid.map((k) => `${k} ${fmtFraction(test[k].fidelity_error_rate, 0)}`).join(", ")}`,
      body: "Numbers in the written text that did not match the calculated values." });
  }
  return out;
}

export function notRun(summary) {
  const test = summary?.splits?.test?.systems || {};
  const items = [];
  if (test["S4-B"] && test["S3q"] && test["S4-B"].n_cases < test["S3q"].n_cases)
    items.push({ name: "S4-B remainder", note: `The rest of the cases beyond n = ${fmtInt(test["S4-B"].n_cases)}.` });
  if (!test["S4-C"]) items.push({ name: "S4-C test", note: "Validation only so far." });
  if (!((test.S1?.nondeterminism?.cases_with_repeats ?? 0) > 1)) items.push({ name: "Repeats", note: "Repeated runs for run-to-run variability were not completed." });
  const hasJudge = Object.values(test).some((s) => Object.keys(s).some((k) => /evidence_support|unsupported_claim/i.test(k)));
  if (!hasJudge) items.push({ name: "Evidence judge", note: "Not complete: only a partial automated check on validation cases exists, so no rates are shown here." });
  if (!summary?.splits?.forward) items.push({ name: "Forward test", note: "S2, S3 and S4-A are scored only after their logged predictions mature. No scored results yet." });
  return items;
}

export function evidenceView({ summary, calibration, protocol }) {
  if (!summary?.available) return { available: false };
  return {
    available: true,
    preliminary: Boolean(summary.splits?.test?.preliminary),
    protocol: protocolView(protocol, summary),
    rows: resultRows(summary), chart: diffChart(summary), validation: validationNote(summary),
    findings: findings(summary, calibration), notRun: notRun(summary),
    notes: (summary.splits?.test?.notes || []).map(scrub),
    disclaimer: scrub(summary.disclaimer || ""),
  };
}

export { DASH };
