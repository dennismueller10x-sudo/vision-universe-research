#!/usr/bin/env node
/* Warteschlange der Reel-Inhalte: welche Aktien als Nächstes eine recherchierte Inhaltsdatei (aktie/reel-content/<T>.json)
   bekommen. Reihenfolge: Bekanntheit (recognitionTier 1, dann 2), danach Börsenwert. Nur Aktien, für die das automatische
   Reel schon läuft. Schreibt nichts. Aufruf: node products/aktie/producer/reel-queue.mjs [--n 20] [--json]
   Mit --veraltet: Inhaltsdateien, die neu recherchiert werden sollten (Aktie nicht mehr im Universum, neues Geschäftsjahr in
   der Aktiendatei, Stand älter als 12 Monate). Der geplante Lauf nimmt diese zuerst. */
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

const ORDER = { "ohne Aktie": 0, "neues Geschäftsjahr": 1, "älter als 12 Monate": 2 };

/* Inhaltsdateien, die neu recherchiert werden sollten. gj der Datei = jüngstes Jahr aus segmente/geldquellen; ohne beide zählt
   nur das Alter. heute als ISO-Datum (Tests). */
export function veraltet({ stocks = STOCKS, done = DONE, heute = new Date().toISOString().slice(0, 10) } = {}) {
  const rows = [], grenze = new Date(Date.parse(heute) - 365 * 864e5).toISOString().slice(0, 10);
  for (const f of readdirSync(done)) {
    if (!f.endsWith(".json") || f === "index.json") continue;
    const c = JSON.parse(readFileSync(join(done, f), "utf8")), ticker = f.slice(0, -5);
    const gj = Math.max(0, ...[c.segmente, c.geldquellen].filter(Boolean).map((x) => +x.gj || 0)) || null;
    let grund = null, aktuell = null;
    if (!existsSync(join(stocks, f))) grund = "ohne Aktie";
    else {
      const d = JSON.parse(readFileSync(join(stocks, f), "utf8"));
      aktuell = (d.fundamentals && d.fundamentals.latest && d.fundamentals.latest.fiscalYear) || null;
      if (gj && aktuell && aktuell > gj) grund = "neues Geschäftsjahr";
      else if (String(c.stand || "") < grenze) grund = "älter als 12 Monate";
    }
    if (grund) rows.push({ ticker, grund, gj, aktuell, stand: c.stand || null });
  }
  return rows.sort((a, b) => ORDER[a.grund] - ORDER[b.grund] || String(a.stand).localeCompare(String(b.stand)) || a.ticker.localeCompare(b.ticker));
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--veraltet")) {
  const i = process.argv.indexOf("--n"), n = i > 0 ? +process.argv[i + 1] : 20, all = veraltet();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ veraltet: all.length, naechste: all.slice(0, n) }, null, 1));
  else { console.log(all.length + " Inhaltsdateien neu recherchieren. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + r.grund + (r.grund === "neues Geschäftsjahr" ? " (" + r.gj + " → " + r.aktuell + ")" : "") + ", Stand " + r.stand); }
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--n"), n = i > 0 ? +process.argv[i + 1] : 20, all = queue();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ offen: all.length, naechste: all.slice(0, n) }, null, 1));
  else { console.log(all.length + " Aktien ohne recherchierte Inhalte. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + r.name + (r.was ? " – " + r.was : "")); }
}
