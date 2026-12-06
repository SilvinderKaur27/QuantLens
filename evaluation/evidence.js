#!/usr/bin/env node
// Evidence-support evaluation.
//   node evaluation/evidence.js judge  --split val --systems S1,S3q [--sample 40]   automated LLM judge (a PROXY)
//   node evaluation/evidence.js export                                          writes results/evidence_annotation.csv
// Statements are the sentences of each system's reasoning (claim units). Humans fill `human_label` in the CSV;
// evaluation/evidence_metrics.py recomputes everything from judge and/or human labels.
const fs = require("fs");
const path = require("path");
const { ROOT } = require("./lib/frozen");
const { createLLM } = require("../server/lib/llm");
const judge = require("../server/prompts/judge");

const RESULTS = path.join(ROOT, "results");
const args = (() => { const a = process.argv.slice(2), o = { _: a[0] }; for (let i = 1; i < a.length; i++) if (a[i].startsWith("--")) o[a[i].slice(2)] = a[i + 1]; return o; })();

/** Sentence-level claim units. Abbreviation-safe enough for numeric finance prose. */
function splitClaims(text) {
  return String(text || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((s) => s.trim()).filter((s) => s.length > 12);
}

function lcg(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }

async function runJudge() {
  const split = args.split, systems = String(args.systems || "S1,S3q").split(",");
  const llm = createLLM({ cacheDir: path.join(RESULTS, "llm_cache"), minIntervalMs: 4200 });
  if (!llm.available()) throw new Error("GEMINI_API_KEY missing: cannot run the automated judge. Use `export` for human-only annotation.");
  const out = path.join(RESULTS, "evidence_judgments.jsonl");
  const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).statement_id) : []);
  for (const sys of systems) {
    const f = path.join(RESULTS, "evidence", split, `${sys}.jsonl`);
    if (!fs.existsSync(f)) { console.log(`no evidence contexts for ${sys} ${split}`); continue; }
    let rows = fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    if (args.sample) { const rnd = lcg(7); rows = rows.map((r) => [rnd(), r]).sort((a, b) => a[0] - b[0]).slice(0, Number(args.sample)).map((x) => x[1]); }
    for (const r of rows) {
      const units = splitClaims(r.reasoning);
      for (let i = 0; i < units.length; i++) {
        const id = `${split}|${sys}|${r.case_id}|${i}`;
        if (done.has(id)) continue;
        let verdict;
        try {
          verdict = (await llm.generateJson({ name: "evidence_judge", promptVersion: judge.VERSION, system: judge.system,
            user: judge.buildUser(units[i], r.context), schema: judge.schema, temperature: 0 })).json;
        } catch (e) { verdict = { label: "ambiguous", rationale: `judge error: ${e.message}`.slice(0, 200), judge_error: true }; }
        fs.appendFileSync(out, JSON.stringify({ statement_id: id, split, system_id: sys, case_id: r.case_id, statement: units[i],
          cited: (r.claim_ids || []).length > 0, judge_label: verdict.label, judge_rationale: verdict.rationale, judge_prompt: judge.VERSION,
          judge_error: !!verdict.judge_error }) + "\n");
      }
    }
    console.log(`judged ${sys} ${split}`);
  }
}

function exportCsv() {
  const src = path.join(RESULTS, "evidence_judgments.jsonl");
  if (!fs.existsSync(src)) throw new Error("results/evidence_judgments.jsonl not found; run `judge` first.");
  const rows = fs.readFileSync(src, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const esc = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cols = ["statement_id", "split", "system_id", "case_id", "statement", "cited", "judge_label", "judge_rationale", "human_label"];
  const dest = path.join(RESULTS, "evidence_annotation.csv");
  let existing = {};
  if (fs.existsSync(dest)) {   // keep any human labels already entered
    const { parse } = require("csv-parse/sync");
    for (const r of parse(fs.readFileSync(dest, "utf8"), { columns: true })) if (r.human_label) existing[r.statement_id] = r.human_label;
  }
  fs.writeFileSync(dest, [cols.join(","), ...rows.map((r) => cols.map((c) => esc(c === "human_label" ? existing[r.statement_id] : r[c])).join(","))].join("\n"));
  console.log(`wrote ${dest} (${rows.length} statements; fill human_label with supported|unsupported|ambiguous)`);
}

if (require.main === module) {
  (args._ === "judge" ? runJudge() : Promise.resolve(args._ === "export" ? exportCsv() : console.log("usage: judge|export"))).catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { splitClaims };
