#!/usr/bin/env node
/* Ein Reel je Firma (Owner 09.12.2026: keine doppelten oder auseinanderlaufenden Inhalte). Mehrere Aktiengattungen derselben
   Firma (gleiche CIK in der Aktiendatei, z. B. GOOGL/GOOG, BRK-A/BRK-B) teilen sich einen Inhalt: die Hauptgattung ist die
   Datei mit dem jüngsten Datenstand (dann Stand, dann größter Börsenwert); die anderen Gattungen sind Kopien mit eigenem Ticker.
   node products/aktie/producer/reel-klassen.mjs            zeigt Gruppen und abweichende Kopien, endet mit 1 bei Abweichung
   node products/aktie/producer/reel-klassen.mjs --sync     schreibt die Kopien neu aus der Hauptgattung
   Wer eine Gattung aktualisiert, aktualisiert damit alle: nach dem Schreiben --sync laufen lassen. */
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PATHS = { stocks: join(ROOT, "discover", "data", "stocks", "US_REAL"), dir: join(ROOT, "aktie", "reel-content") };
const mcap = (d) => (d && d.fundamentals && d.fundamentals.valuation && d.fundamentals.valuation.marketCap && d.fundamentals.valuation.marketCap.value) || 0;
const ohneTicker = (c) => JSON.stringify({ ...c, ticker: null });

export function gruppen(p = PATHS) {
  const by = new Map();
  for (const f of readdirSync(p.dir)) {
    if (!f.endsWith(".json") || f === "index.json" || !existsSync(join(p.stocks, f))) continue;
    const d = JSON.parse(readFileSync(join(p.stocks, f), "utf8")), cik = d.fundamentals && d.fundamentals.cik;
    if (!cik) continue;
    const c = JSON.parse(readFileSync(join(p.dir, f), "utf8"));
    if (!by.has(cik)) by.set(cik, []);
    by.get(cik).push({ ticker: f.slice(0, -5), c, mcap: mcap(d) });
  }
  const out = [];
  for (const [cik, rows] of by) {
    if (rows.length < 2) continue;
    rows.sort((a, b) => String(b.c.datenstand || "").localeCompare(String(a.c.datenstand || "")) || String(b.c.stand || "").localeCompare(String(a.c.stand || "")) || b.mcap - a.mcap || a.ticker.localeCompare(b.ticker));
    const haupt = rows[0];
    out.push({ cik, haupt: haupt.ticker, kopien: rows.slice(1).map((r) => r.ticker), abweichend: rows.slice(1).filter((r) => ohneTicker(r.c) !== ohneTicker(haupt.c)).map((r) => r.ticker) });
  }
  return out.sort((a, b) => a.haupt.localeCompare(b.haupt));
}

/* Kopie einer Hauptgattung: gleicher Inhalt, eigener Ticker. Formatierung wie die Hauptdatei (kompakt oder eingerückt). */
export function sync(p = PATHS) {
  const geschrieben = [];
  for (const g of gruppen(p)) {
    const roh = readFileSync(join(p.dir, g.haupt + ".json"), "utf8"), c = JSON.parse(roh), ein = ((roh.match(/^\{\n( +)"/) || [])[1] || "").length;
    for (const t of g.abweichend) {
      writeFileSync(join(p.dir, t + ".json"), JSON.stringify({ ...c, ticker: t }, null, ein || undefined) + "\n");
      geschrieben.push(t + " ← " + g.haupt);
    }
  }
  return geschrieben;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--sync")) { const w = sync(); console.log(w.length + " Kopien neu geschrieben" + (w.length ? ":\n  " + w.join("\n  ") : "")); }
  else {
    const g = gruppen(), ab = g.filter((x) => x.abweichend.length);
    console.log(g.length + " Firmen mit mehreren Gattungen, " + ab.length + " mit abweichenden Kopien");
    for (const x of ab) console.log("  " + x.haupt + " → " + x.abweichend.join(", ") + " weichen ab");
    process.exit(ab.length ? 1 : 0);
  }
}
