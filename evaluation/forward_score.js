#!/usr/bin/env node
// Scores matured forward-test entries (>= 5 sessions after the decision). Outcome maths lives in Python
// (evaluation/forward_score.py); this wrapper exists so the whole forward workflow is runnable with node.
const { spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const root = path.join(__dirname, "..");
const py = process.env.PYTHON || [".venv312/Scripts/python.exe", ".venv/Scripts/python.exe", ".venv312/bin/python", ".venv/bin/python"]
  .map((p) => path.join(root, p)).find((p) => fs.existsSync(p)) || "python";
const r = spawnSync(py, [path.join(__dirname, "forward_score.py"), ...process.argv.slice(2)], { stdio: "inherit", cwd: root });
if (r.status === 0) console.log("Next: python evaluation/score.py --split forward --systems S0 S1 S2 S3 S4-A");
process.exit(r.status ?? 1);
