// One-time setup: Python venv + dependencies, then npm installs.
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { root } = require("./lib");

const run = (cmd, args, cwd = root) => {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" && cmd === "npm" });
  if (r.status !== 0) process.exit(r.status || 1);
};
const venv = path.join(root, ".venv");
if (!fs.existsSync(venv)) run(process.platform === "win32" ? "python" : "python3", ["-m", "venv", ".venv"]);
const py = path.join(venv, process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
run(py, ["-m", "pip", "install", "-r", "analytics/requirements.txt"]);
run("npm", ["install"], path.join(root, "server"));
run("npm", ["install"], path.join(root, "client"));
if (!fs.existsSync(path.join(root, "server", ".env"))) {
  fs.copyFileSync(path.join(root, ".env.example"), path.join(root, "server", ".env"));
  console.log("Created server/.env from .env.example. Add your GEMINI_API_KEY to enable LLM features.");
}
console.log("\nSetup complete. Start everything with: npm run dev:all");
