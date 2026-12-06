// Read-only access to results/ (written by the evaluation scripts). Nothing is computed here except a
// table lookup for the calibrated probability when, and only when, calibration.json allows exposing it.
const fs = require("fs");
const path = require("path");
const config = require("../config");

function readJson(name, dir = config.resultsDir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); } catch { return null; }
}

function backtestSummary(dir = config.resultsDir) {
  const frozen = readJson("FROZEN.json", dir);
  const out = { available: false, frozen: frozen ? { frozenAt: frozen.frozenAt, gitCommitAtFreeze: frozen.gitCommitAtFreeze } : null, splits: {} };
  for (const split of ["dev", "val", "test", "forward"]) {
    const s = readJson(`scores_${split}.json`, dir);
    if (s) { out.splits[split] = { preliminary: s.preliminary !== false, systems: s.systems, paired: s.paired, notes: s.notes }; out.available = true; }
  }
  out.disclaimer = "Preliminary research results on a small universe and a single test year. Not evidence of predictive skill or profitability.";
  return out;
}

function calibration(dir = config.resultsDir) {
  const c = readJson("calibration.json", dir);
  if (!c) return { available: false, exposeCalibratedProbability: false, reason: "calibration.json not found; run evaluation/calibration.py." };
  return { available: true, ...c };
}

/** Adds calibratedProbability only if the held-out evidence allowed it; otherwise states it is withheld. */
function applyCalibration(outlookBody, dir = config.resultsDir) {
  const c = readJson("calibration.json", dir);
  const o = outlookBody?.outlook;
  if (!o) return outlookBody;
  if (c?.exposeCalibratedProbability && ["Bullish", "Bearish"].includes(o.label) && o.score != null && c.model?.bins?.[o.score]) {
    return { ...outlookBody, calibratedProbability: c.model.bins[o.score].p,
      calibration: { status: "exposed", target: c.target, note: "Empirical hit rate for this score bin (preliminary)." } };
  }
  return { ...outlookBody, calibration: { status: "withheld", reason: c?.reason || "No calibration study found." } };
}
module.exports = { backtestSummary, calibration, applyCalibration, readJson };
