#!/usr/bin/env node
/* Reel-Inhalte für deutsche und europäische Aktien (Owner 20.12.2026: „genau wie die US-Aktien“).
   Dateien: aktie/reel-content/europa/<Kürzel>.json, Kürzel mit Börsensuffix wie in Insights und der Watchlist (SAP.DE, AIR.PA),
   dazu das Feld securityId (discover/data/europe/catalog.json, z. B. ref_SAP_DE_XETR). Eigener Ordner, damit die US-Werkzeuge
   (reel-queue --veraltet, reel-check, reel-fakten, reel-klassen: SEC-Abgleich) die Europa-Dateien nicht als „ohne Aktie“ aufräumen.
   Verzeichnis aktie/reel-content/europa/index.json: tickers (Kürzel → Stand) wie das US-Verzeichnis, dazu securityIds (securityId → Kürzel),
   damit die Aktienseite eine Europa-Aktie über das Kürzel oder die securityId findet.
   Prüfung gegen die Fiscal.ai-Zahlen der Europa-Aktiendatei (discover/data/europe/fundamentals/<securityId>.json) statt gegen die SEC:
   Sparten-Summe ±2 % (wie US) zum Konzernumsatz desselben Geschäftsjahrs, Einheit in der Berichtswährung (€, $, £, CHF, SEK, DKK, NOK), Datenstand nicht nach dem jüngsten Quartal.
   Aufrufe:
     node products/aktie/producer/reel-europa.mjs --plan [--n 40] [--json]   Warteschlange: DAX, dann MDAX, TecDAX, Leitindizes, Rest; je Gruppe Börsenwert
     node products/aktie/producer/reel-europa.mjs --check [<Kürzel> …]       prüft die Dateien (ohne Kürzel: alle)
     node products/aktie/producer/reel-europa.mjs --veraltet [--json]         Dateien mit neuem Geschäftsjahr, neuem Quartal, ohne Aktie, älter als 4 Monate
     node products/aktie/producer/reel-europa.mjs --index [--check]           schreibt bzw. prüft europa/index.json */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { warumFehler } from "./reel-check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));
export const PATHS = { dir: join(ROOT, "aktie", "reel-content", "europa"), europe: join(ROOT, "discover", "data", "europe"),
  ausgelassen: join(ROOT, "products", "aktie", "producer", "reel-ausgelassen-europa.json") };
/* Einheit der Sparten in der Berichtswährung des Unternehmens (Fiscal.ai `fetch.currency`): Euro, bei Dollar-Berichtern (QIAGEN) Dollar,
   sonst Pfund, Franken, Kronen (London, Zürich, Stockholm, Kopenhagen, Oslo): die Zahl steht so im Bericht und wird nicht umgerechnet. */
export const WAEHRUNG = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF", SEK: "SEK", DKK: "DKK", NOK: "NOK", GEL: "GEL" };
export const UNIT = Object.fromEntries(Object.values(WAEHRUNG).flatMap((w) => [["Mrd. " + w, 1e9], ["Mio. " + w, 1e6]]));
/* Felder, die fehlen dürfen, wenn die Firma nichts dazu veröffentlicht: `ohneFelder: { segmente: "Grund in einem Satz" }`. */
const ENTBEHRLICH = ["segmente", "zuletzt"];
const MAX_ALTER_TAGE = 120, BERICHT_TAGE = 60;
/* Reihenfolge der Indizes (Auftrag 21.12.2026: DAX und MDAX bevorzugt). */
export const INDEX_RANG = ["DAX", "MDAX", "TecDAX", "SDAX", "EURO STOXX 50"];
const J = (p) => JSON.parse(readFileSync(p, "utf8"));
const tageVor = (heute, n) => new Date(Date.parse(heute) - n * 864e5).toISOString().slice(0, 10);

/* Europa-Universum: Kürzel → { securityId, name, indexes, marketCap }. Kürzel wie in Insights (erstes Listing). */
export function katalog(europe = PATHS.europe) {
  const cat = J(join(europe, "catalog.json")), out = new Map();
  for (const s of cat.securities || []) {
    const t = (s.listings && s.listings[0] && s.listings[0].ticker) || s.ticker;
    if (t) out.set(t, { ticker: t, securityId: s.securityId, name: s.name, indexes: (s.indexes || []).map((i) => i.index) });
  }
  return out;
}
export function fundamentals(securityId, europe = PATHS.europe) {
  const p = join(europe, "fundamentals", securityId + ".json");
  if (!existsSync(p)) return null;
  const doc = J(p), f = doc.fundamentals || {}, a = (f.latest && f.latest.annual) || {}, t = (f.latest && f.latest.ttm) || {}, v = (x) => (x && typeof x.v === "number" ? x.v : null);
  const mcap = f.valuation && f.valuation.marketCap && (f.valuation.marketCap.value || f.valuation.marketCap.v);
  return { geschaeftsjahr: (f.latest && f.latest.fiscalYear) || f.latestFiscalYear || null, geschaeftsjahrEnde: a.revenue && a.revenue.end, umsatz: v(a.revenue),
    gewinn: v(a.net_income), operativerGewinn: v(a.operating_income), quartalEnde: (t.revenue && t.revenue.end) || null, waehrung: (doc.fetch && doc.fetch.currency) || "EUR", marketCap: typeof mcap === "number" ? mcap : 0 };
}
const rang = (idx) => { const r = INDEX_RANG.findIndex((i) => idx.includes(i)); return r < 0 ? INDEX_RANG.length : r; };
const dateien = (dir) => existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json").sort() : [];

/* Warteschlange: Europa-Aktien mit Geschäftszahlen ohne Datei; DAX zuerst, dann MDAX, TecDAX, SDAX, EURO STOXX 50, Rest; je Gruppe größter Börsenwert. */
export function plan({ dir = PATHS.dir, europe = PATHS.europe, ausgelassen = PATHS.ausgelassen } = {}) {
  const done = new Set(dateien(dir).map((f) => f.slice(0, -5))), rows = [];
  /* Mit Absicht ohne Datei (Mantel, Fonds, nicht mehr gehandelt), je Kürzel ein Grund. */
  if (existsSync(ausgelassen)) for (const t of Object.keys(J(ausgelassen).aktien || {})) done.add(t);
  for (const k of katalog(europe).values()) {
    if (done.has(k.ticker)) continue;
    const f = fundamentals(k.securityId, europe);
    if (!f || !f.umsatz) continue;
    rows.push({ ...k, rang: rang(k.indexes), marketCap: f.marketCap, geschaeftsjahr: f.geschaeftsjahr });
  }
  return rows.sort((a, b) => a.rang - b.rang || b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
}

export function check(t, { dir = PATHS.dir, europe = PATHS.europe, kat = katalog(europe) } = {}) {
  const p = join(dir, t + ".json"), e = [];
  if (!existsSync(p)) return ["Datei fehlt"];
  let c; try { c = J(p); } catch (x) { return ["kein gültiges JSON: " + x.message]; }
  e.push(...R.validateContent(c));
  if (c.ticker !== t) e.push("ticker passt nicht zum Dateinamen");
  if (!/\.[A-Z]{1,3}$/.test(t)) e.push("ticker: Europa-Kürzel mit Börsensuffix (SAP.DE)");
  if (!c.datenstand) e.push("datenstand fehlt: Periodenende des jüngsten gelesenen Jahres- oder Quartalsberichts (JJJJ-MM-TT)");
  if (!Array.isArray(c.belege) || c.belege.length < 2) e.push("belege: mindestens zwei");
  /* Owner 21.12.2026: Europa wie eine neu aufgenommene US-Aktie, vollständig: Geschäftsmodell, Sparten, Burggraben, Zuletzt passiert. */
  for (const feld of ["geschaeft", "segmente", "burggraben", "zuletzt"]) {
    const grund = c.ohneFelder && c.ohneFelder[feld];
    if (c[feld] === undefined && !(ENTBEHRLICH.includes(feld) && typeof grund === "string" && grund.length >= 20)) e.push(feld + " fehlt (vollständig wie eine US-Datei)" + (ENTBEHRLICH.includes(feld) ? "; veröffentlicht die Firma nichts dazu: ohneFelder." + feld + " mit Grund in einem Satz" : ""));
    if (c[feld] !== undefined && grund !== undefined) e.push("ohneFelder." + feld + ": Feld ist vorhanden, Eintrag streichen");
  }
  const wf = warumFehler(c);
  if (wf) e.push(wf);
  const k = kat.get(t);
  if (!k) return e.concat("Aktie nicht im Europa-Universum (discover/data/europe/catalog.json)");
  if (c.securityId !== k.securityId) e.push("securityId: erwartet " + k.securityId);
  const f = fundamentals(k.securityId, europe);
  if (!f) return e.concat("keine Geschäftszahlen (discover/data/europe/fundamentals)");
  if (c.datenstand && f.quartalEnde && c.datenstand > f.quartalEnde && f.geschaeftsjahrEnde && c.datenstand > f.geschaeftsjahrEnde)
    e.push("datenstand " + c.datenstand + " liegt nach dem jüngsten Bericht der Aktiendatei (" + f.quartalEnde + ")");
  for (const feld of ["segmente", "geldquellen"]) {
    const gj = c[feld] && c[feld].gj;
    if (gj !== undefined && f.geschaeftsjahr && gj !== f.geschaeftsjahr && gj !== f.geschaeftsjahr + 1) e.push(feld + ".gj " + gj + " ist nicht das Geschäftsjahr der Aktiendatei (" + f.geschaeftsjahr + ") oder das folgende");
  }
  if (c.segmente && Array.isArray(c.segmente.items)) {
    const u = UNIT[c.segmente.einheit];
    const w = WAEHRUNG[f.waehrung] || f.waehrung;
    if (!u || !c.segmente.einheit.endsWith(w)) e.push("segmente.einheit: „Mrd. " + w + "“ oder „Mio. " + w + "“ (Berichtswährung " + f.waehrung + ")");
    else if (f.umsatz && c.segmente.gj === f.geschaeftsjahr && !c.segmente.ohneSummenabgleich) {
      const sum = c.segmente.items.reduce((a, s) => a + (s.umsatz || 0), 0) * u, dev = sum / f.umsatz - 1;
      if (Math.abs(dev) > 0.02) e.push("Sparten-Umsätze ergeben " + (sum / 1e9).toFixed(2) + " Mrd. " + w + ", Konzernumsatz laut Aktiendatei " + (f.umsatz / 1e9).toFixed(2) + " Mrd. " + w + " (" + (dev * 100).toFixed(1) + " %); weicht die Abgrenzung ab (Banken, Versicherer), segmente.ohneSummenabgleich mit Grund");
    }
    if (c.segmente.ohneSummenabgleich !== undefined && (typeof c.segmente.ohneSummenabgleich !== "string" || c.segmente.ohneSummenabgleich.length < 20)) e.push("segmente.ohneSummenabgleich: Grund in einem Satz");
  }
  return e;
}

/* Veraltet: nicht mehr im Universum, neues Geschäftsjahr in der Aktiendatei, ein jüngeres Quartal seit mindestens 60 Tagen
   (Bericht und Gnade wie bei den US-Aktien), ohne Datenstand, älter als 4 Monate. */
export function veraltet({ dir = PATHS.dir, europe = PATHS.europe, heute = new Date().toISOString().slice(0, 10) } = {}) {
  const kat = katalog(europe), rows = [];
  for (const file of dateien(dir)) {
    const t = file.slice(0, -5), c = J(join(dir, file)), k = kat.get(t);
    const gj = Math.max(0, ...[c.segmente, c.geldquellen].filter(Boolean).map((x) => +x.gj || 0)) || null;
    let grund = null, f = null;
    if (!k) grund = "ohne Aktie";
    else {
      f = fundamentals(k.securityId, europe);
      if (gj && f && f.geschaeftsjahr && f.geschaeftsjahr > gj) grund = "neues Geschäftsjahr";
      else if (f && f.quartalEnde && String(c.datenstand || "") < f.quartalEnde && f.quartalEnde <= tageVor(heute, BERICHT_TAGE)) grund = "neuer Bericht";
      else if (!c.datenstand) grund = "ohne Datenstand";
      else if (String(c.stand || "") < tageVor(heute, MAX_ALTER_TAGE)) grund = "älter als 4 Monate";
    }
    if (grund) rows.push({ ticker: t, securityId: k ? k.securityId : c.securityId || null, grund, gj, aktuell: f && f.geschaeftsjahr, quartal: f && f.quartalEnde, stand: c.stand || null, datenstand: c.datenstand || null, marketCap: (f && f.marketCap) || 0 });
  }
  return rows.sort((a, b) => (a.grund === "ohne Aktie" ? 0 : 1) - (b.grund === "ohne Aktie" ? 0 : 1) || b.marketCap - a.marketCap || a.ticker.localeCompare(b.ticker));
}

export function buildIndex(dir = PATHS.dir) {
  const tickers = {}, securityIds = {}, errors = [];
  for (const f of dateien(dir)) {
    const c = J(join(dir, f)), e = R.validateContent(c);
    if (c.ticker + ".json" !== f) e.push("Dateiname passt nicht zum Ticker " + c.ticker);
    if (!/^ref_[A-Z0-9_]+$/.test(c.securityId || "")) e.push("securityId fehlt");
    if (e.length) errors.push(...e.map((x) => "europa/" + f + ": " + x)); else { tickers[c.ticker] = c.stand; securityIds[c.securityId] = c.ticker; }
  }
  return { index: { schema: "vu-reel-index-1", note: "Erzeugt von products/aktie/producer/reel-europa.mjs --index; nicht von Hand ändern. Dateien: /aktie/reel-content/europa/<Kürzel>.json.", tickers, securityIds }, errors };
}

const MAIN = process.argv[1] === fileURLToPath(import.meta.url);
if (MAIN) {
  const args = process.argv.slice(2), json = args.includes("--json"), n = (() => { const i = args.indexOf("--n"); return i >= 0 ? +args[i + 1] : 40; })();
  if (args.includes("--plan")) {
    const all = plan();
    if (json) console.log(JSON.stringify({ offen: all.length, naechste: all.slice(0, n) }, null, 1));
    else { console.log(all.length + " Europa-Aktien mit Geschäftszahlen ohne Reel-Inhalt. Die nächsten " + n + ":"); for (const r of all.slice(0, n)) console.log(r.ticker.padEnd(10) + r.name + " (" + (r.indexes[0] || "ohne Index") + "), " + (r.marketCap / 1e9).toFixed(1).replace(".", ",") + " Mrd."); }
  } else if (args.includes("--veraltet")) {
    const all = veraltet();
    if (json) console.log(JSON.stringify({ veraltet: all.length, naechste: all }, null, 1));
    else { console.log(all.length + " Europa-Inhaltsdateien neu recherchieren:"); for (const r of all) console.log(r.ticker.padEnd(10) + r.grund + ", Stand " + r.stand + ", Datenstand " + r.datenstand); }
  } else if (args.includes("--index")) {
    const { index, errors } = buildIndex(), text = JSON.stringify(index, null, 1) + "\n", out = join(PATHS.dir, "index.json");
    if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
    if (args.includes("--check")) { const cur = existsSync(out) ? readFileSync(out, "utf8") : ""; if (cur !== text) { console.error("aktie/reel-content/europa/index.json ist nicht aktuell: node products/aktie/producer/reel-europa.mjs --index"); process.exit(1); } }
    else writeFileSync(out, text);
    console.log(Object.keys(index.tickers).length + " Europa-Reel-Inhalte");
  } else if (args.includes("--check")) {
    const ts = args.filter((x) => !x.startsWith("--")), kat = katalog(), list = ts.length ? ts : dateien(PATHS.dir).map((f) => f.slice(0, -5));
    let bad = 0;
    for (const t of list) { const e = check(t, { kat }); if (e.length) { bad++; console.log(t + ": FEHLER\n  " + e.join("\n  ")); } else console.log(t + ": ok"); }
    process.exit(bad ? 1 : 0);
  } else console.log("Aufruf: --plan | --check [<Kürzel> …] | --veraltet | --index [--check]");
}
