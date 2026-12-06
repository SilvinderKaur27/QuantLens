// Node twin of evaluation/frozen.py: same hash rule (CRLF -> LF, sha256).
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const FROZEN_PATH = path.join(ROOT, "results", "FROZEN.json");

const sha256File = (p) => crypto.createHash("sha256")
  .update(fs.readFileSync(p).toString("latin1").replace(/\r\n/g, "\n"), "latin1").digest("hex");

class FrozenProtocolError extends Error { constructor(m) { super(m); this.name = "FrozenProtocolError"; } }

function verifyFrozen({ root = ROOT, frozenPath = FROZEN_PATH } = {}) {
  if (!fs.existsSync(frozenPath)) {
    throw new FrozenProtocolError("results/FROZEN.json is missing. Run `python evaluation/freeze.py create` after development on dev/val and before touching the test period.");
  }
  const doc = JSON.parse(fs.readFileSync(frozenPath, "utf8"));
  const bad = [];
  for (const [rel, digest] of Object.entries(doc.files)) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) bad.push(`${rel} (missing)`);
    else if (sha256File(p) !== digest) bad.push(`${rel} (changed)`);
  }
  if (bad.length) throw new FrozenProtocolError(`Frozen protocol violated; these files differ from FROZEN.json: ${bad.join(", ")}`);
  return doc;
}
module.exports = { verifyFrozen, FrozenProtocolError, sha256File, ROOT };
