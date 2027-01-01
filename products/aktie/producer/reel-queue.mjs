#!/usr/bin/env node
/* Warteschlange der Reel-Inhalte: welche Aktien als Nächstes eine recherchierte Inhaltsdatei (aktie/reel-content/<T>.json)
   bekommen. Reihenfolge: größter Börsenwert zuerst (Owner 07.12.2026); mit Absicht ausgelassene Aktien stehen in
   reel-ausgelassen.json. Schreibt nichts. Aufruf: node products/aktie/producer/reel-queue.mjs [--n 20] [--json]
   Mit --veraltet: Inhaltsdateien, die neu recherchiert werden sollten (Aktie nicht mehr im Universum, neues Geschäftsjahr in
   der Aktiendatei, neuer Quartals- oder Jahresbericht seit dem Datenstand der Datei, Stand älter als 4 Monate).
   Aktualitätsregel (Owner 09.12.2026): ein Reel darf höchstens ein paar Wochen hinter den Meldungen der Firma liegen.
   Jede Datei nennt in `datenstand` das Periodenende des jüngsten berücksichtigten Berichts (10-Q/10-K). Liegt bei der SEC
   ein jüngerer Bericht vor, der seit mindestens GNADE_TAGE eingereicht ist, wird die Datei neu recherchiert. Mit --plan [--n 150]: Wochenplan des geplanten Laufs, Aktualisierung und
   neue Aktien zusammen nach Börsenwert. */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));
const STOCKS = join(ROOT, "discover", "data", "stocks", "US_REAL"), DONE = join(ROOT, "aktie", "reel-content");
const SEC = join(ROOT, "quant", "data", "sec", "consumer");
export const GNADE_TAGE = 21, MAX_ALTER_TAGE = 120;
const tageVor = (heute, n) => new Date(Date.parse(heute) - n * 864e5).toISOString().slice(0, 10);

/* Jüngstes Periodenende eines Berichts der Firma, der bis `bis` eingereicht war (SEC-Bündel: Zeilen
   [jahr, fp, periodenende, wert, eingereicht, accn, ...] für Umsatz und Gewinn, Quartal und Jahr). */
export function letzterBericht(bundle, bis) {
  let best = null;
  for (const art of ["quarterly", "annual"]) for (const m of ["revenue", "net_income"]) {
    for (const r of (bundle && bundle[art] && bundle[art][m]) || []) {
      if (!Array.isArray(r) || typeof r[2] !== "string" || typeof r[4] !== "string" || r[4] > bis) continue;
      if (!best || r[2] > best.ende) best = { ende: r[2], eingereicht: r[4], form: r[1] === "FY" ? "10-K" : "10-Q" };
      else if (r[2] === best.ende && r[1] === "FY") best.form = "10-K";
    }
  }
  return best;
}
function bundleFor(d, sec) {
  const cik = d && d.fundamentals && d.fundamentals.cik;
  if (!cik) return null;
  const f = join(sec, "CIK" + String(cik).padStart(10, "0") + ".json");
  try { return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; } catch (e) { return null; }
}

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

const ORDER = { "ohne Aktie": 0, "neues Geschäftsjahr": 1, "neuer Bericht": 2, "ohne Datenstand": 3, "älter als 4 Monate": 4 };

/* Inhaltsdateien, die neu recherchiert werden sollten. gj der Datei = jüngstes Jahr aus segmente/geldquellen; ohne beide zählt
   nur das Alter. heute als ISO-Datum (Tests). */
export function veraltet({ stocks = STOCKS, done = DONE, sec = SEC, heute = new Date().toISOString().slice(0, 10) } = {}) {
  const rows = [], grenze = tageVor(heute, MAX_ALTER_TAGE), eingereichtBis = tageVor(heute, GNADE_TAGE);
  for (const f of readdirSync(done)) {
    if (!f.endsWith(".json") || f === "index.json") continue;
    const c = JSON.parse(readFileSync(join(done, f), "utf8")), ticker = f.slice(0, -5);
    const gj = Math.max(0, ...[c.segmente, c.geldquellen].filter(Boolean).map((x) => +x.gj || 0)) || null;
    let grund = null, aktuell = null, marketCap = 0, bericht = null;
    if (!existsSync(join(stocks, f))) grund = "ohne Aktie";
    else {
      const d = JSON.parse(readFileSync(join(stocks, f), "utf8"));
      marketCap = mcap(d);
      aktuell = (d.fundamentals && d.fundamentals.latest && d.fundamentals.latest.fiscalYear) || null;
      bericht = letzterBericht(bundleFor(d, sec), eingereichtBis);
      if (gj && aktuell && aktuell > gj) grund = "neues Geschäftsjahr";
      else if (bericht && String(c.datenstand || "") < bericht.ende) grund = "neuer Bericht";
      else if (!c.datenstand) grund = "ohne Datenstand";
      else if (String(c.stand || "") < grenze) grund = "älter als 4 Monate";
    }
    if (grund) rows.push({ ticker, grund, gj, aktuell, stand: c.stand || null, datenstand: c.datenstand || null, bericht, marketCap });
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

/* Dateien ohne „Warum?“ (Owner 23.12.2026), größter Börsenwert zuerst. Kein Grund für „veraltet“: der Wochenlauf trägt das Feld mit
   dem nächsten Bericht nach; diese Liste ist für einen zusätzlichen Lauf, der die großen Werte vorzieht. */
export function ohneWarum({ stocks = STOCKS, done = DONE } = {}) {
  const rows = [];
  for (const f of readdirSync(done)) {
    if (!f.endsWith(".json") || f === "index.json" || !existsSync(join(stocks, f))) continue;
    const c = JSON.parse(readFileSync(join(done, f), "utf8"));
    if (!c.warum && !c.warumOffen) rows.push({ ticker: f.slice(0, -5), datenstand: c.datenstand || null, marketCap: mcap(JSON.parse(readFileSync(join(stocks, f), "utf8"))) });
  }
  return rows.sort((a, b) => b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
}

/* „Warum?“, die bald verschwindet (270 Tage nach dem Periodenende, aktie/reel.js#WARUM_TAGE): meist Auslandsfirmen, deren jüngere Quartale
   nur im 6-K stehen. Der Aktualisierungslauf sucht dort mit scripts/filings/stories.mjs nach jüngeren Gründen. */
export function warumAlt({ stocks = STOCKS, done = DONE, heute = new Date().toISOString().slice(0, 10), tage = 150 } = {}) {
  const rows = [], grenze = tageVor(heute, tage);
  for (const f of readdirSync(done)) {
    if (!f.endsWith(".json") || f === "index.json" || !existsSync(join(stocks, f))) continue;
    const c = JSON.parse(readFileSync(join(done, f), "utf8"));
    if (c.warum && c.warum.periode < grenze) rows.push({ ticker: f.slice(0, -5), periode: c.warum.periode, marketCap: mcap(JSON.parse(readFileSync(join(stocks, f), "utf8"))) });
  }
  return rows.sort((a, b) => b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
}

/* Europa (Owner 20.12.2026: deutsche und europäische Aktien „genau wie die US-Aktien“): Titel mit Geschäftszahlen aus Fiscal.ai
   (discover/data/europe/fundamentals) bekommen das datengetriebene Geschäftszahlen-Reel (studio/reels/tools/stock_storyboard.mjs,
   Vorlage aktie-geschaeftszahlen, in Euro). Reihenfolge wie bei den US-Aktien: größter Börsenwert zuerst. bereit = Storyboard ohne
   Lücke und in Euro; sonst der Grund (z. B. „Euro-Umrechnung“, solange der EZB-Kurs des Kurstags fehlt). Schreibt nichts.
   Aufruf: node products/aktie/producer/reel-queue.mjs --europa [--n 20] [--json] */
export async function europa({ root = ROOT } = {}) {
  const { allEurope } = await import("../../../studio/reels/tools/stock_storyboard.mjs");
  return (await allEurope(root)).map((x) => ({ securityId: x.securityId, ticker: x.ticker, name: x.name, indexes: x.indexes, marketCap: x.marketCap || 0,
    bereit: x.result.ok === true, fehlt: x.result.ok ? [] : x.result.fehlt || [x.result.reason], hinweis: x.hinweis, href: "/discover/#/s/EUROPE/" + encodeURIComponent(x.securityId) }))
    .sort((a, b) => b.bereit - a.bereit || b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
}

const MAIN = process.argv[1] === fileURLToPath(import.meta.url), ARG = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const mrd = (x) => x ? (x / 1e9).toFixed(1).replace(".", ",") + " Mrd. $" : "ohne Börsenwert";
if (MAIN && process.argv.includes("--europa")) {
  /* EZB-Kurse wie die Aktienseite aus dem Datenzweig (fxReference); ohne Netz bleibt der Stand im Arbeitsbaum. */
  if (!process.env.CI && !process.env.VU_FX_OHNE_ABRUF) (await import("../../../products/screener/producer/build-europe.mjs")).fetchDataBranch(ROOT);
  const n = ARG("--n", 20), all = await europa(), bereit = all.filter((r) => r.bereit);
  if (process.argv.includes("--json")) console.log(JSON.stringify({ titel: all.length, bereit: bereit.length, naechste: all.slice(0, n) }, null, 1));
  else {
    console.log(all.length + " Europa-Aktien mit Geschäftszahlen, " + bereit.length + " bereit für das Geschäftszahlen-Reel (in Euro). Die nächsten " + n + ":");
    for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(10) + r.name + (r.indexes.length ? " (" + r.indexes[0] + ")" : "") + ", " + (r.marketCap ? (r.marketCap / 1e9).toFixed(1).replace(".", ",") + " Mrd." : "ohne Börsenwert") + (r.bereit ? "" : " – fehlt: " + r.fehlt.join(", ")));
  }
} else if (MAIN && process.argv.includes("--warum-alt")) {
  const all = warumAlt();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ offen: all.length, naechste: all.slice(0, ARG("--n", 2000)) }, null, 1));
  else console.log(all.length + " „Warum?“ zu einem Periodenende vor mehr als 150 Tagen (für tickers in modus=stories):\n" + all.map((r) => r.ticker).join(","));
} else if (MAIN && process.argv.includes("--ohne-warum")) {
  const n = ARG("--n", 20), all = ohneWarum();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ offen: all.length, naechste: all.slice(0, n) }, null, 1));
  else { console.log(all.length + " Inhaltsdateien ohne „Warum?“. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + "Datenstand " + r.datenstand + ", " + mrd(r.marketCap)); }
} else if (MAIN && process.argv.includes("--plan")) {
  const p = plan(ARG("--n", 150));
  if (process.argv.includes("--json")) console.log(JSON.stringify(p, null, 1));
  else {
    console.log(p.aufraeumen.length + " Dateien ohne Aktie (entfernen oder unter neuem Kürzel anlegen):");
    for (const r of p.aufraeumen) console.log("  " + r.ticker);
    console.log(p.offen + " Aktien zu recherchieren, die nächsten " + p.recherche.length + " nach Börsenwert:");
    for (const r of p.recherche) console.log(r.ticker.padEnd(7) + r.art.padEnd(14) + r.grund + (r.grund === "neues Geschäftsjahr" ? " (" + r.gj + " → " + r.aktuell + ")" : r.grund === "neuer Bericht" ? " (" + r.bericht.form + " bis " + r.bericht.ende + ", Datei " + (r.datenstand || "ohne Datenstand") + ")" : "") + ", " + mrd(r.marketCap));
  }
} else if (MAIN && process.argv.includes("--veraltet")) {
  /* Europa-Dateien (aktie/reel-content/europa/, reel-europa.mjs) laufen im selben Wochenlauf mit, Prüfung gegen Fiscal.ai statt SEC. */
  const n = ARG("--n", 20), all = veraltet(), eu = (await import("./reel-europa.mjs")).veraltet();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ veraltet: all.length, naechste: all.slice(0, n), europa: eu }, null, 1));
  else {
    console.log(all.length + " Inhaltsdateien neu recherchieren. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + r.grund + (r.grund === "neues Geschäftsjahr" ? " (" + r.gj + " → " + r.aktuell + ")" : "") + ", Stand " + r.stand + ", " + mrd(r.marketCap));
    console.log(eu.length + " Europa-Inhaltsdateien neu recherchieren (Skill reel-inhalte, Abschnitt Europa):"); for (const r of eu) console.log("  " + r.ticker.padEnd(10) + r.grund + ", Datenstand " + r.datenstand);
  }
} else if (MAIN) {
  const n = ARG("--n", 20), all = queue();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ offen: all.length, naechste: all.slice(0, n) }, null, 1));
  else { console.log(all.length + " Aktien ohne recherchierte Inhalte. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(7) + r.name + (r.was ? " – " + r.was : "") + ", " + mrd(r.marketCap)); }
}
