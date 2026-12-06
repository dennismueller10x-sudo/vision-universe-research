#!/usr/bin/env node
/* Warteschlange der Reel-Inhalte: welche Aktien als Nächstes eine recherchierte Inhaltsdatei (aktie/reel-content/<T>.json)
   bekommen. Reihenfolge: Bekanntheit (recognitionTier 1, dann 2), danach Börsenwert. Nur Aktien, für die das automatische
   Reel schon läuft. Schreibt nichts. Aufruf: node products/aktie/producer/reel-queue.mjs [--n 20] [--json] */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));
const STOCKS = join(ROOT, "discover", "data", "stocks", "US_REAL"), DONE = join(ROOT, "aktie", "reel-content");

export function queue() {
  const rows = [];
  for (const f of readdirSync(STOCKS)) {
    if (existsSync(join(DONE, f))) continue;
    const d = JSON.parse(readFileSync(join(STOCKS, f), "utf8"));
    if (!R.compose(d, null)) continue;
    const v = d.fundamentals && d.fundamentals.valuation && d.fundamentals.valuation.marketCap;
    rows.push({ ticker: d.symbol, name: d.companyName, tier: d.recognitionTier || 9, marketCap: (v && v.value) || 0, was: d.was || "", industry: d.industry || "" });
  }
  return rows.sort((a, b) => a.tier - b.tier || b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--n"), n = i > 0 ? +process.argv[i + 1] : 20, all = queue();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ offen: all.length, naechste: all.slice(0, n) }, null, 1));
  else { console.log(all.length + " Aktien ohne recherchierte Inhalte. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + r.name + (r.was ? " – " + r.was : "")); }
}
