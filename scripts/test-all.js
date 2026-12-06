// Runs every offline test suite: Python (pytest) then Node (node --test). Fails if either fails.
const { spawnSync } = require("child_process");
const path = require("path");
const { root, findPython } = require("./lib");

const steps = [
  ["pytest: analytics", findPython(), ["-m", "pytest", "-q"], path.join(root, "analytics")],
  ["pytest: evaluation", findPython(), ["-m", "pytest", "-q"], path.join(root, "evaluation")],
  ["node: server", process.execPath, ["--test", "test/"], path.join(root, "server")],
  ["node: evaluation", process.execPath, ["--test", "test/"], path.join(root, "evaluation")],
  ["node: client", process.execPath, ["--test", "test/"], path.join(root, "client")],
];
let failed = false;
for (const [name, cmd, args, cwd] of steps) {
  if (!require("fs").existsSync(path.join(cwd, name.startsWith("pytest") ? "." : "test"))) continue;
  console.log(`\n=== ${name} ===`);
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, QUANTLENS_OFFLINE: "1" } });
  if (r.status !== 0) { failed = true; console.error(`FAILED: ${name}`); }
}
process.exit(failed ? 1 : 0);
