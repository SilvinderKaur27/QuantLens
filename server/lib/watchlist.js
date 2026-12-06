const fs = require("fs");
const path = require("path");
const config = require("../config");

const TICKER_RE = /^[A-Z0-9.^=-]{1,30}$/;

function createWatchlist(file = path.join(config.dataDir, "watchlist.json")) {
  const read = () => { try { const j = JSON.parse(fs.readFileSync(file, "utf8")); return Array.isArray(j.tickers) ? j.tickers : []; } catch { return []; } };
  const write = (tickers) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ tickers }, null, 1)); return tickers; };
  return {
    list: read,
    add(t) { const x = String(t || "").trim().toUpperCase(); if (!TICKER_RE.test(x)) throw new Error("Invalid ticker format."); const l = read(); return l.includes(x) ? l : write([...l, x]); },
    remove(t) { const x = String(t || "").trim().toUpperCase(); return write(read().filter((y) => y !== x)); },
  };
}
module.exports = { createWatchlist };
