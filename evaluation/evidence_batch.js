#!/usr/bin/env node
// Batched variant of `evidence.js judge`, for small request quotas (see docs/PROTOCOL_AMENDMENT.md).
//   GEMINI_MODEL=<judge model> node evaluation/evidence_batch.js
// Same label definitions as server/prompts/judge.js; several cases per request; the judge is not told which
// system wrote a statement. Appends to results/evidence_judgments.jsonl and skips finished statements.
const fs = require("fs");
const path = require("path");
const { ROOT } = require("./lib/frozen");
const { createLLM } = require("../server/lib/llm");
const judge = require("../server/prompts/judge");
const { splitClaims } = require("./evidence");

const RESULTS = path.join(ROOT, "results");
const OUT = path.join(RESULTS, "evidence_judgments.jsonl");
const SYSTEMS = ["S1", "S3q"], CASES_PER_CALL = 5, TEST_CASES = 40;
const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

const system = `${judge.system}
You receive several independent items. Each item has its own evidence and a list of statements with ids.
Judge every statement ONLY against the evidence of its own item. Return one verdict per statement id.`;
const schema = { type: "object", properties: { verdicts: { type: "array", items: { type: "object",
  properties: { id: { type: "string" }, label: judge.schema.properties.label, rationale: { type: "string" } },
  required: ["id", "label", "rationale"] } } }, required: ["verdicts"] };

function casesFor(split) {
  const by = Object.fromEntries(SYSTEMS.map((s) => [s, new Map(lines(path.join(RESULTS, "evidence", split, `${s}.jsonl`)).map((r) => [r.case_id, r]))]));
  let ids = [...by.S1.keys()].filter((id) => by.S3q.has(id)).sort();
  if (split === "test") {   // the same seeded 40 cases of the frozen subsample for both systems
    const keep = new Set(JSON.parse(fs.readFileSync(path.join(RESULTS, "subsamples", "test_120.json"), "utf8")).case_ids);
    let s = 7; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    ids = ids.filter((id) => keep.has(id)).map((id) => [rnd(), id]).sort((a, b) => a[0] - b[0]).slice(0, TEST_CASES).map((x) => x[1]);
  }
  return ids.map((id) => ({ split, id, rows: SYSTEMS.map((sys) => ({ sys, ...by[sys].get(id) })) }));
}

async function main() {
  const llm = createLLM({ minIntervalMs: 13000 });
  const done = new Set(lines(OUT).map((r) => r.statement_id));
  const cases = [...casesFor("val"), ...casesFor("test")];
  let failures = 0;
  for (let i = 0; i < cases.length; i += CASES_PER_CALL) {
    const items = [], wanted = new Map();
    for (const c of cases.slice(i, i + CASES_PER_CALL)) for (const r of c.rows) {
      const statements = splitClaims(r.reasoning).map((text, n) => ({ sid: `${c.split}|${r.sys}|${c.id}|${n}`, text })).filter((x) => !done.has(x.sid));
      if (!statements.length) continue;
      items.push({ evidence: r.context, statements: statements.map((x) => {
        const id = `s${wanted.size + 1}`; wanted.set(id, { ...x, split: c.split, sys: r.sys, caseId: c.id, cited: (r.claim_ids || []).length > 0 });
        return { id, text: x.text };
      }) });
    }
    if (!wanted.size) continue;
    try {
      const { json } = await llm.generateJson({ name: "evidence_judge_batch", promptVersion: `${judge.VERSION}-batch`, system,
        user: JSON.stringify({ items }), schema, temperature: 0, maxOutputTokens: 16000 });
      const got = new Map(json.verdicts.map((v) => [v.id, v]));
      for (const [id, w] of wanted) {
        const v = got.get(id);
        if (!v) continue;   // left unjudged; a rerun picks it up
        fs.appendFileSync(OUT, JSON.stringify({ statement_id: w.sid, split: w.split, system_id: w.sys, case_id: w.caseId, statement: w.text,
          cited: w.cited, judge_label: v.label, judge_rationale: v.rationale, judge_prompt: `${judge.VERSION}-batch`, judge_model: llm.model, judge_error: false }) + "\n");
      }
      failures = 0;
      console.log(`${w2(i)}/${cases.length} cases: ${got.size} verdicts`);
    } catch (e) {
      console.log(`${w2(i)}/${cases.length} cases FAILED: ${String(e.message).slice(0, 140)}`);
      if (++failures >= 3 || /PerDay/.test(e.message)) { console.log("stopping"); break; }
    }
  }
}
const w2 = (i) => i + CASES_PER_CALL;

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
