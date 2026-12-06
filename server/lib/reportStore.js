// File-backed report persistence (no DB). Keeps the last N reports.
const fs = require("fs");
const path = require("path");
const config = require("../config");

const ID_RE = /^[A-Za-z0-9^._-]{1,80}$/;

function createReportStore({ dir = path.join(config.dataDir, "reports"), keep = config.reportsKept } = {}) {
  const file = (id) => path.join(dir, `${id}.json`);
  return {
    save(report) {
      if (!ID_RE.test(report.reportId)) throw new Error("Invalid report id.");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file(report.reportId), JSON.stringify(report));
      const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"))
        .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
      for (const old of files.slice(keep)) fs.rmSync(path.join(dir, old.f), { force: true });
      return report.reportId;
    },
    get(id) {
      if (!ID_RE.test(id)) return null;
      try { return JSON.parse(fs.readFileSync(file(id), "utf8")); } catch { return null; }
    },
    list() {
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir).filter((f) => f.endsWith(".json"))
        .map((f) => { try { const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
          return { reportId: r.reportId, ticker: r.inputs?.ticker, generatedAt: r.meta?.generatedAt, mode: r.meta?.mode, overallStatus: r.overallStatus }; } catch { return null; } })
        .filter(Boolean).sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)));
    },
  };
}
module.exports = { createReportStore, ID_RE };
