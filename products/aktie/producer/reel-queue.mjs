#!/usr/bin/env node
/* Warteschlange der Reel-Inhalte: welche Aktien als Nächstes eine recherchierte Inhaltsdatei (aktie/reel-content/<T>.json)
   bekommen. Reihenfolge: größter Börsenwert zuerst (Owner 07.12.2026); mit Absicht ausgelassene Aktien stehen in
   reel-ausgelassen.json. Schreibt nichts. Aufruf: node products/aktie/producer/reel-queue.mjs [--n 20] [--json]
   Mit --veraltet: Inhaltsdateien, die neu recherchiert werden sollten (Aktie nicht mehr im Universum, neues Geschäftsjahr in
   der Aktiendatei, Stand älter als 12 Monate). Mit --plan [--n 150]: Wochenplan des geplanten Laufs, Aktualisierung und
   neue Aktien zusammen nach Börsenwert. */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));
const STOCKS = join(ROOT, "discover", "data", "stocks", "US_REAL"), DONE = join(ROOT, "aktie", "reel-content");

const SKIP = join(dirname(fileURLToPath(import.meta.url)), "reel-ausgelassen.json");
const mcap = (d) => { const v = d && d.fundamentals && d.fundamentals.valuation && d.fundamentals.valuation.marketCap; return (v && v.value) || 0; };
const ausgelassen = (skip) => existsSync(skip) ? JSON.parse(readFileSync(skip, "utf8")).aktien || {} : {};

/* Neue Aktien ohne Inhaltsdatei, größte Marktkapitalisierung zuerst (Owner 07.12.2026). Mit Absicht ausgelassene Aktien
   (reel-ausgelassen.json: SPACs, Fonds, Trusts, Anleihen) zählen nicht. */
export function queue({ stocks = STOCKS, done = DONE, skip = SKIP } = {}) {
  const rows = [], aus = ausgelassen(skip);
  for (const f of readdirSync(stocks)) {
    if (!f.endsWith(".json") || existsSync(join(done, f)) || aus[f.slice(0, -5)]) continue;
    const d = JSON.parse(readFileSync(join(stocks, f), "utf8"));
    rows.push({ ticker: d.symbol || f.slice(0, -5), name: d.companyName || "", marketCap: mcap(d), was: d.was || "", industry: d.industry || "", zahlen: !!R.compose(d, null) });
  }
  return rows.sort((a, b) => b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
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
    let grund = null, aktuell = null, marketCap = 0;
    if (!existsSync(join(stocks, f))) grund = "ohne Aktie";
    else {
      const d = JSON.parse(readFileSync(join(stocks, f), "utf8"));
      marketCap = mcap(d);
      aktuell = (d.fundamentals && d.fundamentals.latest && d.fundamentals.latest.fiscalYear) || null;
      if (gj && aktuell && aktuell > gj) grund = "neues Geschäftsjahr";
      else if (String(c.stand || "") < grenze) grund = "älter als 12 Monate";
    }
    if (grund) rows.push({ ticker, grund, gj, aktuell, stand: c.stand || null, marketCap });
  }
  /* „ohne Aktie“ ist nur Aufräumen und steht vorn; sonst größte Marktkapitalisierung zuerst (Owner 07.12.2026). */
  return rows.sort((a, b) => (a.grund === "ohne Aktie" ? 0 : 1) - (b.grund === "ohne Aktie" ? 0 : 1) || b.marketCap - a.marketCap || ORDER[a.grund] - ORDER[b.grund] || a.ticker.localeCompare(b.ticker));
}

/* Wochenplan: Aufräumen („ohne Aktie“) plus höchstens n Aktien aus Aktualisierung und neuen Aktien zusammen, größte
   Marktkapitalisierung zuerst, egal ob alt oder neu. */
export function plan(n = 150, opts = {}) {
  const v = veraltet(opts), weg = v.filter((r) => r.grund === "ohne Aktie");
  const rest = [...v.filter((r) => r.grund !== "ohne Aktie").map((r) => ({ ...r, art: "aktualisieren" })),
    ...queue(opts).map((r) => ({ ...r, art: "neu", grund: "noch kein Reel" }))]
    .sort((a, b) => b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
  return { aufraeumen: weg, recherche: rest.slice(0, n), offen: rest.length };
}

const MAIN = process.argv[1] === fileURLToPath(import.meta.url), ARG = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const mrd = (x) => x ? (x / 1e9).toFixed(1).replace(".", ",") + " Mrd. $" : "ohne Börsenwert";
if (MAIN && process.argv.includes("--plan")) {
  const p = plan(ARG("--n", 150));
  if (process.argv.includes("--json")) console.log(JSON.stringify(p, null, 1));
  else {
    console.log(p.aufraeumen.length + " Dateien ohne Aktie (entfernen oder unter neuem Kürzel anlegen):");
    for (const r of p.aufraeumen) console.log("  " + r.ticker);
    console.log(p.offen + " Aktien zu recherchieren, die nächsten " + p.recherche.length + " nach Börsenwert:");
    for (const r of p.recherche) console.log(r.ticker.padEnd(7) + r.art.padEnd(14) + r.grund + (r.grund === "neues Geschäftsjahr" ? " (" + r.gj + " → " + r.aktuell + ")" : "") + ", " + mrd(r.marketCap));
  }
} else if (MAIN && process.argv.includes("--veraltet")) {
  const n = ARG("--n", 20), all = veraltet();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ veraltet: all.length, naechste: all.slice(0, n) }, null, 1));
  else { console.log(all.length + " Inhaltsdateien neu recherchieren. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + r.grund + (r.grund === "neues Geschäftsjahr" ? " (" + r.gj + " → " + r.aktuell + ")" : "") + ", Stand " + r.stand + ", " + mrd(r.marketCap)); }
} else if (MAIN) {
  const n = ARG("--n", 20), all = queue();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ offen: all.length, naechste: all.slice(0, n) }, null, 1));
  else { console.log(all.length + " Aktien ohne recherchierte Inhalte. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + r.name + (r.was ? " – " + r.was : "") + ", " + mrd(r.marketCap)); }
}
