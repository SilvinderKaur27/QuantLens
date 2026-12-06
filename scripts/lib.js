// Shared helpers for the root run/test scripts (no dependencies).
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

function findPython() {
  if (process.env.PYTHON) return process.env.PYTHON;
  for (const rel of [".venv312/Scripts/python.exe", ".venv/Scripts/python.exe", ".venv312/bin/python", ".venv/bin/python"]) {
    const p = path.join(root, rel);
    if (fs.existsSync(p)) return p;
  }
  return process.platform === "win32" ? "python" : "python3";
}
module.exports = { root, findPython };
