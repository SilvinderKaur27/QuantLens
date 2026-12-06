// Starts Flask (5001), Express (5000) and Vite (5173) together. Ctrl+C stops all.
const { spawn } = require("child_process");
const path = require("path");
const { root, findPython } = require("./lib");

const procs = [
  { name: "analytics", cmd: findPython(), args: ["app.py"], cwd: path.join(root, "analytics") },
  { name: "server   ", cmd: "npm", args: ["run", "dev"], cwd: path.join(root, "server"), shell: true },
  { name: "client   ", cmd: "npm", args: ["run", "dev"], cwd: path.join(root, "client"), shell: true },
];
const children = procs.map((p) => {
  const c = spawn(p.cmd, p.args, { cwd: p.cwd, shell: !!p.shell, env: process.env });
  const tag = `[${p.name}]`;
  c.stdout.on("data", (d) => process.stdout.write(String(d).replace(/^/gm, tag + " ")));
  c.stderr.on("data", (d) => process.stderr.write(String(d).replace(/^/gm, tag + " ")));
  c.on("exit", (code) => console.log(`${tag} exited with code ${code}`));
  return c;
});
const stop = () => { children.forEach((c) => { try { c.kill(); } catch { /* already gone */ } }); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
