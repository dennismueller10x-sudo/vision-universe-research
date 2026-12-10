#!/usr/bin/env node
/* Prüft Reel-Inhaltsdateien gegen Schema, Wortwahl und die Geschäftszahlen der Aktiendatei.
   node products/aktie/producer/reel-check.mjs --info AAPL MSFT   zeigt, was die Aktiendatei weiß (Name, Geschäftsjahr, Umsatz)
   node products/aktie/producer/reel-check.mjs AAPL MSFT          prüft aktie/reel-content/<T>.json (ohne Ticker: alle)
   Regel: die Summe der Sparten-Umsätze weicht höchstens 6 % vom Konzernumsatz desselben Geschäftsjahrs ab; dazu die Widersprüche
   der Faktenprüfung (reel-fakten.mjs: Datenstand, Geldquellen-Anteile, Margen-Schätzfrage). Schreibt nichts. */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { pruefe, bundle } from "./reel-fakten.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));
const STOCKS = join(ROOT, "discover", "data", "stocks", "US_REAL"), DIR = join(ROOT, "aktie", "reel-content");
const UNIT = { "Mrd. $": 1e9, "Mio. $": 1e6 };
const detail = (t) => { const p = join(STOCKS, t + ".json"); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
/* Geschäftsjahr von Sparten und Geldquellen: das der Aktiendatei oder das nächste, wenn die Aktiendatei nachhinkt (ausländische
   Emittenten, Owner 10.12.2026: neue Jahreszahlen dürfen nicht an der Aktiendatei scheitern). Älter oder weiter voraus blockiert. */
export function gjFehler(feld, gj, aktieGj, jahr = new Date().getFullYear()) {
  if (gj === aktieGj) return null;
  if (typeof gj === "number" && gj === aktieGj + 1 && gj <= jahr) return null;
  return feld + ".gj " + gj + " ist nicht das Geschäftsjahr der Aktiendatei (" + aktieGj + ") oder das folgende";
}

const facts = (d) => {
  const f = d.fundamentals || {}, a = (f.latest && f.latest.annual) || {}, v = (k) => (a[k] && typeof a[k].v === "number" ? a[k].v : null);
  const gj = (f.latest && f.latest.fiscalYear) || null;
  /* Veraltete Jahreszahlen der Aktiendatei (älter als zwei Jahre) binden die Recherche nicht: dann gilt das jüngste berichtete Jahr. */
  if (gj && gj < new Date().getFullYear() - 2) return { ticker: d.symbol, name: d.companyName, was: d.was || "", branche: [d.sectorLabel, d.industry].filter(Boolean).join(" · "), geschaeftsjahr: null,
    hinweis: "Jahreszahlen der Aktiendatei sind veraltet (" + gj + "): jüngstes berichtetes Geschäftsjahr recherchieren" };
  return { ticker: d.symbol, name: d.companyName, was: d.was || "", branche: [d.sectorLabel, d.industry].filter(Boolean).join(" · "), geschaeftsjahr: gj,
    geschaeftsjahrEnde: a.revenue && a.revenue.end, umsatz: v("revenue"), operativerGewinn: v("operating_income"), gewinn: v("net_income") };
};
export function check(t) {
  const p = join(DIR, t + ".json"), e = [];
  if (!existsSync(p)) return ["Datei fehlt"];
  let c; try { c = JSON.parse(readFileSync(p, "utf8")); } catch (x) { return ["kein gültiges JSON: " + x.message]; }
  e.push(...R.validateContent(c));
  if (c.ticker !== t) e.push("ticker passt nicht zum Dateinamen");
  /* Aktualität (Owner 09.12.2026): wer eine Datei schreibt, trägt den Datenstand ein (jüngster gelesener 10-Q/10-K). */
  if (!c.datenstand) e.push("datenstand fehlt: Periodenende des jüngsten gelesenen 10-Q/10-K (JJJJ-MM-TT)");
  const d = detail(t);
  if (!d) return e.concat("Aktie nicht im Universum");
  const k = facts(d);
  if (c.segmente && Array.isArray(c.segmente.items)) {
    const u = UNIT[c.segmente.einheit];
    if (!u) e.push("segmente.einheit: „Mrd. $“ oder „Mio. $“");
    else if (k.umsatz) {
      const sum = c.segmente.items.reduce((a, s) => a + (s.umsatz || 0), 0) * u, dev = sum / k.umsatz - 1;
      const gjF = gjFehler("segmente", c.segmente.gj, k.geschaeftsjahr);
      if (gjF) e.push(gjF);
      else if (c.segmente.gj !== k.geschaeftsjahr) { /* neueres Jahr als die Aktiendatei: Summe nicht vergleichbar */ }
      else if (Math.abs(dev) > 0.06) e.push("Sparten-Umsätze ergeben " + R.usd(sum) + ", Konzernumsatz " + R.usd(k.umsatz) + " (" + (dev * 100).toFixed(1) + " %)");
    }
  }
  if (c.geldquellen && k.geschaeftsjahr) { const gjF = gjFehler("geldquellen", c.geldquellen.gj, k.geschaeftsjahr); if (gjF) e.push(gjF); }
  /* Faktenprüfung gegen die SEC-Zahlen der Firma (reel-fakten.mjs, Owner 09.12.2026): Widersprüche blockieren. */
  e.push(...pruefe(c, bundle(t)).fehler);
  if (!e.length && !R.compose(d, c).deep) e.push("Reel nimmt die Datei nicht an");
  return e;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), info = args.includes("--info"), ts = args.filter((x) => !x.startsWith("--"));
  if (info) { for (const t of ts) { const d = detail(t); console.log(JSON.stringify(d ? facts(d) : { ticker: t, fehler: "nicht im Universum" })); } }
  else {
    const list = ts.length ? ts : readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5));
    let bad = 0;
    for (const t of list) { const e = check(t); if (e.length) { bad++; console.log(t + ": FEHLER\n  " + e.join("\n  ")); } else console.log(t + ": ok"); }
    process.exit(bad ? 1 : 0);
  }
}
