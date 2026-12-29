#!/usr/bin/env node
/* Folgetest U: L1 mit hoechstens 10, 20, 30 oder 50 Aktien statt rund 140. Forschung, nicht zertifiziert. Festlegung in PROTOKOLL.md.
   Aufruf: wenige.mjs --tafel=<ordner> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { lesen } from "./tafel.mjs";
import { vorhersage, rangIm, depot, mess, kurve, zehn, kursStand, REGELN } from "./kombi.mjs";
const { securityIdForTicker } = createRequire(import.meta.url)("../../../core/identity.js");
export const GROESSEN = Object.freeze([10, 20, 30, 50]), VERSUCHE = 8, L1 = REGELN["L1 Kurs dreht mit"];
/* Nachtrag: nur Beschreibung, keine weitere Pruefung. */
export const NACHBARN = Object.freeze([["die besten 5", { hoechstens: 5 }], ["die besten 8", { hoechstens: 8 }], ["die besten 12", { hoechstens: 12 }], ["die besten 15", { hoechstens: 15 }], ["die besten 10, dreifache Kosten", { hoechstens: 10, kosten: 3 }], ["die besten 10, einen Monat spaeter", { hoechstens: 10, verzug: 1 }]]);
const sharpe = (a) => { const m = a.reduce((p, x) => p + x, 0) / a.length; return m / Math.sqrt(a.reduce((p, x) => p + (x - m) ** 2, 0) / (a.length - 1)) * Math.sqrt(12); };
export function pruefen(t, sage, namen = [], band = [1, 1000]) {
  const rang = rangIm(t, sage, band), D = (o) => { const wer = [], d = depot(t, rang, L1, "beides", band, { ...o, wer }); return { d, wer }; }, basis = D({}), da = basis.d.map((x, i) => (x && x.spy !== null && x.netto !== null ? i : -1)).filter((i) => i >= 0);
  const zeile = ({ d, wer }, name) => {
    const ix = da.filter((i) => d[i] && d[i].netto !== null), r = ix.map((i) => d[i].netto), m = mess(ix.map((i) => [d[i].monat, d[i].netto - basis.d[i].netto])), spy = mess(ix.map((i) => [d[i].monat, d[i].netto - d[i].spy])), y = Object.values(m.jeJahr);
    return { name, monate: r.length, ...kurve(r), sharpe: sharpe(r), titel: ix.reduce((p, i) => p + d[i].titel, 0) / ix.length, neuJeJahr: ix.reduce((p, i) => p + d[i].neu, 0) / ix.length * 12, gegenL1: m, gegenSpy: spy, namen: Object.fromEntries(namen.map((k) => [k, ix.filter((i) => wer[i].has(t.meta.ids.indexOf(securityIdForTicker(k)))).length])),
      bestanden: m.t >= 2 && m.p * VERSUCHE < 0.05 && m.bis2017.jahr > 0 && m.ab2018.jahr > 0 && y.filter((x) => x > 0).length >= 0.6 * y.length, reihe: ix.map((i) => [d[i].monat, d[i].netto]) };
  };
  return { schema: "vu-wenige-1", label: "Forschung, nicht zertifiziert", basis: zeile(basis, "L1"), ergebnis: GROESSEN.flatMap((n) => [zeile(D({ hoechstens: n }), "jeden Monat die besten " + n), zeile(D({ plaetze: n }), n + " Plätze, halten bis zum Verkauf")]), nachbarn: NACHBARN.map(([name, o]) => zeile(D(o), name)), zehn: zehn(t, rang, band), kurs: Object.fromEntries(kursStand(t)) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), t = lesen(arg("tafel")), e = pruefen(t, vorhersage(t), ["NVDA", "PLTR", "TSLA"]);
  fs.writeFileSync(arg("out"), JSON.stringify(e)); for (const x of [e.basis, ...e.ergebnis, ...e.nachbarn]) { const { reihe, ...z } = x; console.log("WENIGE " + JSON.stringify(z)); }
}
