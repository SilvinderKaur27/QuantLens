// Snapshots the protocol facts shown on the Evidence page from their sources in the repo:
//   results/FROZEN.json, evaluation/config.json, docs/RESULTS_TABLES.md (contamination note).
// Run:  node scripts/sync-protocol.mjs        (a test fails if the committed snapshot has drifted)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

export function buildProtocol() {
  const frozen = JSON.parse(read("results/FROZEN.json"));
  const config = JSON.parse(read("evaluation/config.json"));
  const tables = read("docs/RESULTS_TABLES.md");
  const m = tables.match(/\*\*Contamination note:\*\*([\s\S]*?)\r?\n\r?\n/);
  return {
    source: "results/FROZEN.json, evaluation/config.json, docs/RESULTS_TABLES.md",
    protocolVersion: frozen.protocolVersion,
    frozenAt: frozen.frozenAt,
    gitCommitAtFreeze: frozen.gitCommitAtFreeze,
    statement: frozen.statement,
    splits: { dev: frozen.splits.dev, val: frozen.splits.val, test: frozen.splits.test },
    purgeGapSessions: frozen.splits.purgeGapSessions,
    tickers: config.universe.tickers,
    benchmark: config.universe.benchmark,
    selectionRule: config.universe.selectionRule,
    llmSubsample: config.llmTestSubsample,
    horizonSessions: config.calendar.horizonSessions,
    systems: config.systems,
    contaminationNote: m ? m[1].replace(/`/g, "").replace(/\s+/g, " ").trim() : null,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(root, "client", "src", "data", "protocol.json");
  fs.writeFileSync(out, JSON.stringify(buildProtocol(), null, 2) + "\n");
  console.log("wrote", path.relative(root, out));
}
