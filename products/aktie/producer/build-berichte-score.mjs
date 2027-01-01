#!/usr/bin/env node
/* Berichts-Score je Aktie fuer das Fenster „Geschäftsbericht“ (aktie/bericht.js): Platz 0 bis 100 der Vorhersage aus Berichten und gemeldeten
   Zahlen (ohne Kurs) unter den 1.000 meistgehandelten US-Aktien, Verlauf je Monat, Wenden und die groessten Veraenderungen der Zahlen.
   Eingabe: Ergebnis von scripts/research/gross/kombi.mjs --produkt=1 (research.yml, phase these-kombi-produkt); Pruefung: PROTOKOLL.md, Folgetest Q.
   Nur Aktien mit Berichtskarte. Ohne bestandene Pruefung wird nichts geschrieben.
   --breit: Ergebnis von kombi.mjs --breit=1 fuer Firmen ausserhalb der Tafel; ergaenzt, und ersetzt nur bei neuerem Bericht (Folgetest T, Nachtrag Y).
   --weniger=1: bewusst deutlich weniger Aktien zulassen (sonst bricht der Lauf ab und der alte Stand bleibt).
   Aufruf: node products/aktie/producer/build-berichte-score.mjs --ein=kombi.json [--breit=breit.json] [--out=aktie/berichte-score] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const { securityIdForTicker, shardKey } = createRequire(import.meta.url)("../../../core/identity.js");
/* Nur Bausteine, bei denen „mehr als andere Firmen“ ohne Fachwissen verstaendlich ist. */
export const NAMEN = Object.freeze({ ttmUmsatz1: "Umsatzwachstum", ttmOp1: "Wachstum des operativen Gewinns", grossMargin: "Bruttomarge", netMargin: "Gewinnmarge", fcfMargin: "Cashflow-Marge", roe: "Eigenkapitalrendite", vorauszahlung: "Vorauszahlungen von Kunden", forschung: "Forschungsausgaben" });
export const SCHEMA = "vu-berichte-score-1";
/** Die drei groessten Veraenderungen gegen das Vorjahr (Platz 0 bis 100 unter allen Firmen der Tafel); ab 5 Plaetzen Unterschied. */
export function veraendert(treiber, vorher, jetzt) {
  if (!vorher || !jetzt) return [];
  return treiber.map((k, i) => [NAMEN[k], vorher[i], jetzt[i]]).filter(([n, a, b]) => n && Number.isFinite(a) && Number.isFinite(b) && Math.abs(b - a) >= 5).sort((x, y) => Math.abs(y[2] - y[1]) - Math.abs(x[2] - x[1])).slice(0, 3);
}
/** Gruende je Bericht (aktie/berichte-verlauf/, erst geladen, wenn die Score-Seite aufgeht): [eingereicht, Monat, {Thema: Punkte}, Werte]. */
export function verlauf(d, tickers) {
  const S = {}; for (const t of [...tickers].sort()) { const f = d.firmen[securityIdForTicker(t)]; if (f?.berichte?.length && Number.isFinite(f.score.at(-1))) (S[shardKey(t)] ||= {})[t] = f.berichte; } return S;
}
export function zeilen(d, tickers) {
  if (d.schema !== "vu-berichts-score-1" || !d.test?.bestanden) throw new Error("Berichts-Score: Eingabe fehlt oder Pruefung nicht bestanden");
  const S = {};
  for (const t of [...tickers].sort()) {
    const f = d.firmen[securityIdForTicker(t)]; if (!f || !Number.isFinite(f.score.at(-1))) continue;
    (S[shardKey(t)] ||= {})[t] = { ab: f.ab, score: f.score, wenden: f.wenden, neu: veraendert(d.treiber, f.vorJahr, f.jetzt), ...(f.depot.length ? { depot: f.depot.at(-1), zeiten: f.depot } : {}), ...(Number.isInteger(f.kurs) ? { kurs: f.kurs } : {}) };
  }
  return S;
}
/** Breite Tafel dazu: nur Firmen ohne eigenen Score, nur mit bestandener Pruefung und gleichem Stand. */
export function ergaenzt(d, b) {
  if (!b) return d; if (b.schema !== d.schema || !b.breit || !b.test?.bestanden) { console.log("::warning::Berichts-Score: breite Pruefung nicht bestanden, nur die Tafel gilt"); return d; }
  if (b.stand !== d.stand || JSON.stringify([b.treiber, b.fakten]) !== JSON.stringify([d.treiber, d.fakten])) throw new Error("Berichts-Score: breite Tafel passt nicht zum Stand");
  /* Nachtrag Y: Kennt die breite Tafel einen neueren Bericht, zeigt die Seite deren Score; Depot und Kurs-Teil der Regel bleiben aus der Haupttafel.
     Ohne Umsatz im neuen Bericht (gemeinsame Meldungen wie Duke, NextEra) waere der Vergleich falsch, dann gilt weiter die Haupttafel. */
  const jU = d.fakten.indexOf("umsatz"), neuester = (f) => f?.berichte?.at(-1)?.[0] || "", firmen = { ...b.firmen, ...d.firmen };
  for (const [k, f] of Object.entries(d.firmen)) { const w = b.firmen[k]; if (w && neuester(w) > neuester(f) && Number.isFinite(w.berichte.at(-1)[3][jU]) && Number.isFinite(w.score.at(-1))) firmen[k] = { ...w, depot: f.depot, ...(Number.isInteger(f.kurs) ? { kurs: f.kurs } : {}) }; }
  return { ...d, firmen };
}
/** Schutz vor Massenverlust: Verliert ein Lauf mehr als 5 % der Scores (etwa weil die breite Tafel fehlt), bleibt der alte Stand und der Lauf wird rot; der zweite Termin im Monat holt ihn nach. */
export function genug(neu, alt) { if (Number.isInteger(alt) && neu < alt * 0.95) throw new Error("Berichts-Score: nur " + neu + " statt " + alt + " Aktien, alter Stand bleibt"); return neu; }
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, v) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3) || v, out = arg("out", "aktie/berichte-score"), d = ergaenzt(JSON.parse(fs.readFileSync(arg("ein"), "utf8")), arg("breit") ? JSON.parse(fs.readFileSync(arg("breit"), "utf8")) : null);
  /* --kurs=a.json,b.json: Kurs-Teil der Regel aus einem anderen Lauf zum selben Stand (wenige.mjs, luecke.mjs), wenn die Eingabe ihn noch nicht hat. */
  for (const f of arg("kurs", "").split(",").filter(Boolean)) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")).kurs)) if (d.firmen[k] && !Number.isInteger(d.firmen[k].kurs)) d.firmen[k].kurs = v;
  const T = JSON.parse(fs.readFileSync("aktie/berichte/index.json", "utf8")).ticker, S = zeilen(d, T), V = verlauf(d, T), raus = arg("verlauf", "aktie/berichte-verlauf");
  if (Object.keys(V).length < Object.keys(S).length * 0.9) throw new Error("Berichts-Score: Gruende je Bericht fehlen");
  const count = Object.values(S).reduce((n, z) => n + Object.keys(z).length, 0), stand = path.join(out, "index.json");
  if (arg("weniger") !== "1") genug(count, fs.existsSync(stand) ? JSON.parse(fs.readFileSync(stand, "utf8")).count : null);
  const lege = (dir, X, kopf) => { fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(dir)) if (f.endsWith(".json") && f !== "index.json" && !X[f.slice(0, -5)]) fs.unlinkSync(path.join(dir, f)); for (const [k, z] of Object.entries(X)) fs.writeFileSync(path.join(dir, k + ".json"), JSON.stringify({ ...kopf, firmen: z }) + "\n"); };
  lege(out, S, { schema: SCHEMA, stand: d.stand }); lege(raus, V, { schema: "vu-berichte-verlauf-1", stand: d.stand, fakten: d.fakten });
  fs.writeFileSync(stand, JSON.stringify({ schema: SCHEMA, asOf: d.stand, count }) + "\n");
  console.log("Berichts-Score: " + count + " Aktien in " + Object.keys(S).length + " Dateien, Stand " + d.stand);
}
