#!/usr/bin/env node
/* Verzeichnis der recherchierten Reel-Inhalte: aktie/reel-content/index.json nennt je Ticker den Recherche-Stand.
   Die Aktienseite lädt es einmal und holt die Inhaltsdatei nur, wenn es sie gibt (kein 404 je Aktie).
   Aufruf: node products/aktie/producer/build-reel-index.mjs [--out <datei>] [--check]
   --check schreibt nichts und endet mit 1, wenn das Verzeichnis nicht zu den Dateien passt oder eine Datei ungültig ist. */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DIR = join(ROOT, "aktie", "reel-content");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));

export function buildIndex(dir = DIR) {
  const tickers = {}, errors = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json") && x !== "index.json").sort()) {
    const c = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const e = R.validateContent(c);
    if (c.ticker + ".json" !== f) e.push("Dateiname passt nicht zum Ticker " + c.ticker);
    if (e.length) errors.push(...e.map((x) => f + ": " + x)); else tickers[c.ticker] = c.stand;
  }
  return { index: { schema: "vu-reel-index-1", note: "Erzeugt von products/aktie/producer/build-reel-index.mjs; nicht von Hand ändern.", tickers }, errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const { index, errors } = buildIndex();
  const text = JSON.stringify(index, null, 1) + "\n", out = arg("--out") || join(DIR, "index.json");
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  if (process.argv.includes("--check")) {
    let cur = ""; try { cur = readFileSync(out, "utf8"); } catch { /* fehlt */ }
    if (cur !== text) { console.error("aktie/reel-content/index.json ist nicht aktuell: node products/aktie/producer/build-reel-index.mjs"); process.exit(1); }
  } else writeFileSync(out, text);
  console.log(Object.keys(index.tickers).length + " Reel-Inhalte");
}
