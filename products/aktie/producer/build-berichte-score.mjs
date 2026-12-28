#!/usr/bin/env node
/* Berichts-Score je Aktie fuer das Fenster „Geschäftsbericht“ (aktie/bericht.js): Platz 0 bis 100 der Vorhersage aus Berichten und gemeldeten
   Zahlen (ohne Kurs) unter den 1.000 meistgehandelten US-Aktien, Verlauf je Monat, Wenden und die groessten Veraenderungen der Zahlen.
   Eingabe: Ergebnis von scripts/research/gross/kombi.mjs --produkt=1 (research.yml, phase these-kombi-produkt); Pruefung: PROTOKOLL.md, Folgetest Q.
   Nur Aktien mit Berichtskarte. Ohne bestandene Pruefung wird nichts geschrieben.
   Aufruf: node products/aktie/producer/build-berichte-score.mjs --ein=kombi.json [--out=aktie/berichte-score] */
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
export function zeilen(d, tickers) {
  if (d.schema !== "vu-berichts-score-1" || !d.test?.bestanden) throw new Error("Berichts-Score: Eingabe fehlt oder Pruefung nicht bestanden");
  const S = {};
  for (const t of [...tickers].sort()) {
    const f = d.firmen[securityIdForTicker(t)]; if (!f || !Number.isFinite(f.score.at(-1))) continue;
    (S[shardKey(t)] ||= {})[t] = { ab: f.ab, score: f.score, wenden: f.wenden, neu: veraendert(d.treiber, f.vorJahr, f.jetzt) };
  }
  return S;
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, v) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3) || v, out = arg("out", "aktie/berichte-score"), d = JSON.parse(fs.readFileSync(arg("ein"), "utf8"));
  const S = zeilen(d, JSON.parse(fs.readFileSync("aktie/berichte/index.json", "utf8")).ticker);
  fs.mkdirSync(out, { recursive: true }); for (const f of fs.readdirSync(out)) if (f.endsWith(".json") && f !== "index.json" && !S[f.slice(0, -5)]) fs.unlinkSync(path.join(out, f));
  for (const [k, z] of Object.entries(S)) fs.writeFileSync(path.join(out, k + ".json"), JSON.stringify({ schema: SCHEMA, stand: d.stand, firmen: z }) + "\n");
  const count = Object.values(S).reduce((n, z) => n + Object.keys(z).length, 0); fs.writeFileSync(path.join(out, "index.json"), JSON.stringify({ schema: SCHEMA, asOf: d.stand, count }) + "\n");
  console.log("Berichts-Score: " + count + " Aktien in " + Object.keys(S).length + " Dateien, Stand " + d.stand);
}
