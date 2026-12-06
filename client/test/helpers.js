// Test helpers: real API responses recorded from the running services (test/fixtures) and a
// vite server-side loader so JSX components can be rendered to static markup without a browser.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const here = path.dirname(fileURLToPath(import.meta.url));
export const fixture = (name) => JSON.parse(fs.readFileSync(path.join(here, "fixtures", name), "utf8"));

let server;
export async function loadModule(rel) {
  server ??= await createServer({
    root: path.join(here, ".."), appType: "custom", logLevel: "silent",
    server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
  });
  return server.ssrLoadModule(rel);
}
export async function closeLoader() { if (server) { await server.close(); server = undefined; } }

export async function render(rel, props) {
  const mod = await loadModule(rel);
  return renderToStaticMarkup(React.createElement(mod.default, props));
}

/** The same assembled value App builds after the six existing requests. */
export function analysisData() {
  const stock = fixture("stock_stock.json");
  return {
    ticker: "RELIANCE.NS", marketTicker: "^NSEI", stock,
    trend: fixture("stock_trend.json"), marketTrend: fixture("bench_trend.json"),
    options: fixture("options.json"),
    stockOutlook: fixture("stock_outlook.json").outlook, marketOutlook: fixture("bench_outlook.json").outlook,
    stockPrice: stock.lastClose, ratePercent: 5, strike: 1350, days: 30,
  };
}
