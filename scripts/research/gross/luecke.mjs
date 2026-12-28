#!/usr/bin/env node
/* Warum hat eine Aktie mit Berichtskarte keinen Berichts-Score? Nur Zaehlung, keine Kurse. Forschung, nicht zertifiziert.
   Aufruf: luecke.mjs --tafel=<breite Tafel> --out=<datei> */
import fs from "node:fs";
import { createRequire } from "node:module";
import { lesen } from "./tafel.mjs";
import { kursStand } from "./kombi.mjs";
const { securityIdForTicker } = createRequire(import.meta.url)("../../../core/identity.js"), arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3);
const t = lesen(arg("tafel")), { K, monate, spalten, ids, sic } = t.meta, T = JSON.parse(fs.readFileSync("aktie/berichte/index.json", "utf8")).ticker, ix = new Map(ids.map((k, i) => [k, i])), o = monate.slice(0, -1).reduce((n, m) => n + m.n, 0), zeile = new Map(), je = new Map();
for (let r = 0; r < t.meta.N; r++) { je.set(t.S[r], (je.get(t.S[r]) || 0) + 1); if (r >= o) zeile.set(t.S[r], r); }
const FELD = ["alterMeldung", "umsatz", "ttmUmsatz1", "ttmOp1", "netMargin", "equityToAssets"], aus = {}, zahl = {};
for (const x of T) {
  const s = ix.get(securityIdForTicker(x)), r = zeile.get(s), da = r === undefined ? null : Object.fromEntries(FELD.map((k) => [k, Number.isFinite(t.P[r * K + spalten.indexOf(k)])]));
  const g = s === undefined ? "keine Kursreihe" : !sic[s] ? "keine SEC-Zuordnung" : !da ? "heute nicht in der Tafel (unter 1 Dollar oder Historie zu kurz)" : da.ttmUmsatz1 || da.ttmOp1 ? "Score moeglich" : !da.alterMeldung ? "keine Quartalsmeldung" : da.umsatz ? "kein Jahresvergleich" : "kein Umsatz gemeldet";
  aus[x] = [g, sic[s] || null, je.get(s) || 0, da && r !== undefined ? t.rang[r] : null]; zahl[g] = (zahl[g] || 0) + 1;
}
fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-luecke-1", stand: monate.at(-1).date, zahl, aktien: aus, kurs: Object.fromEntries(kursStand(t)) })); console.log("LUECKE " + JSON.stringify(zahl));
