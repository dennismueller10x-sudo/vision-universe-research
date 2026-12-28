#!/usr/bin/env node
/* Grosssuche Berichte, Teil 10 (Folgetest L): Bericht sagt, wessen Geschaeft waechst; Kurs sagt, wann der Markt es merkt. Forschung, nicht zertifiziert.
   Protokoll: PROTOKOLL.md. Vorhersage nur aus Berichten und Zahlen (kein Kurs), je Pruefjahr aus Monaten gelernt, deren Ergebnis schon bekannt war.
   Monatliches Depot mit Kauf- und Verkaufsregel statt fester Haltedauer; gleich gewichtet, Kosten je Wechsel.
   Aufruf: kombi.mjs --tafel=<ordner> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import { lesen } from "./tafel.mjs";
import { ridge, satz } from "./ki.mjs";
import { tWert, blockP } from "./suche.mjs";
import { fitGBM, predict } from "../../technical/ki-engine/gbm.mjs";
const ok = (x) => x === x && x !== undefined, av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const BEREICHE = Object.freeze({ "Rang 1 bis 1.000": [1, 1000], "Rang 1.001 bis 2.000": [1001, 2000] });
/* g = Rang der Vorhersage im Bereich (0 bis 1); w(k) = Rang eines Kursmerkmals. rein = kaufen, raus = verkaufen. Fehlt ein Kursmerkmal, wird weder gekauft noch deswegen verkauft. */
export const REGELN = Object.freeze({
  "L1 Kurs dreht mit": { kurs: { rein: (w) => w("rs3") >= 0.5 && w("rs6") >= 0.5, raus: (w) => w("rs6") < 0.3 } },
  "L2 Markt reagiert auf die Meldung": { kurs: { rein: (w) => w("reaktion") >= 0.8, raus: (w) => w("reaktion") < 0.5 } },
  "L3 noch nicht eingepreist": { kurs: { rein: (w) => w("geschaeftVorKurs1") >= 0.5 && w("rs3") >= 0.5, raus: (w) => w("rs3") < 0.2 } },
});
export const REIN = 0.8, RAUS = 0.5, VERSUCHE = Object.keys(REGELN).length * Object.keys(BEREICHE).length;
export function vorhersage(t, { baeume = 150, ab = 2013, h = 12, ziele = ["ttmUmsatz1", "ttmOp1"], minLern = 5000 } = {}) {
  const { K, N, monate, spalten } = t.meta, F = satz(t.meta, "berichte"), start = []; let o = 0; for (const m of monate) { start.push(o); o += m.n; }
  const zeile = monate.map((m, e) => { const q = new Map(); for (let r = start[e]; r < start[e] + m.n; r++) q.set(t.S[r], r); return q; }), jahr = (e) => +monate[e].date.slice(0, 4), X = (r) => Float32Array.from(F, ([, j]) => t.P[r * K + j]), aus = new Float32Array(N).fill(NaN);
  for (const y of [...new Set(monate.map((_, e) => jahr(e)))].filter((q) => q >= ab)) {
    const erster = monate.findIndex((_, e) => jahr(e) === y), test = []; monate.forEach((m, e) => { if (jahr(e) === y) for (let r = start[e]; r < start[e] + m.n; r++) test.push(r); }); const summe = new Float64Array(test.length); let da = 0;
    for (const z of ziele) {
      const jz = spalten.indexOf(z), L = [], Y = []; if (jz < 0) throw new Error("Merkmal fehlt: " + z);
      for (let e = 0; e + h <= erster; e++) for (let r = start[e]; r < start[e] + monate[e].n; r++) { const q = zeile[e + h].get(t.S[r]), d = q === undefined ? NaN : t.P[q * K + jz]; if (ok(d)) { L.push(X(r)); Y.push(d); } }
      if (L.length < minLern) continue; da++; const a = ridge(L, Y), b = fitGBM(L, Y, { trees: baeume, depth: 4, lr: 0.05, seed: y }); test.forEach((r, i) => { const x = X(r); summe[i] += a.sage(x) + predict(b, x); });
    }
    /* Ohne eigene Zahlen (kein gemeldetes Wachstum) keine Vorhersage. */
    if (da === ziele.length) test.forEach((r, i) => { if (ziele.some((z) => ok(t.P[r * K + spalten.indexOf(z)]))) aus[r] = summe[i]; });
  }
  return aus;
}
/** Depot je Monat: haelt bis zur Verkaufsregel. art: "beides", "kurs" (ohne Vorhersage) oder "bericht" (ohne Kurs). Kosten: halber Wechsel bei Kauf und bei Verkauf. */
export function depot(t, rang, regel, art, [von, bis]) {
  const { K, monate, spalten } = t.meta, H = t.meta.horizonte.length, h1 = t.meta.horizonte.indexOf(1), J = Object.fromEntries(spalten.map((k, j) => [k, j])), jv = J.lowVol, aus = []; let o = 0, alt = new Map();
  for (const m of monate) {
    const neu = new Map(), alle = [], felder = Array.from({ length: 5 }, () => []), gewaehlt = []; let kosten = 0, bereit = false;
    for (let r = o; r < o + m.n; r++) {
      const w = (k) => t.P[r * K + J[k]], g = rang[r], s = t.S[r], x = t.R[r * H + h1], im = t.rang[r] >= von && t.rang[r] <= bis; if (ok(g)) bereit = true;
      const v = t.P[r * K + jv], f = ok(v) ? Math.min(4, Math.floor(v * 5)) : -1; if (im && ok(x)) { alle.push(x); if (f >= 0) felder[f].push(x); }
      if (art !== "kurs" && !ok(g)) continue;
      const rein = im && (art === "kurs" || g >= REIN) && (art === "bericht" || regel.kurs.rein(w)), raus = (art !== "kurs" && g < RAUS) || (art !== "bericht" && regel.kurs.raus(w)) || t.rang[r] > 2000;
      if (alt.has(s) ? !raus : rein && !raus) { neu.set(s, t.bps[r] / 1e4); if (!alt.has(s)) kosten += t.bps[r] / 1e4; if (ok(x)) gewaehlt.push([x, f]); }
    }
    for (const [s, b] of alt) if (!neu.has(s)) kosten += b;
    o += m.n; if (!bereit) { alt = new Map(); aus.push(null); continue; }
    const n = gewaehlt.length, netto = n ? av(gewaehlt.map((x) => x[0])) - kosten / Math.max(1, neu.size) : null, mit = gewaehlt.filter((x) => x[1] >= 0);
    aus.push(n >= 10 && alle.length >= 100 ? { monat: m.date, netto, alle: av(alle), gleichSchwankend: mit.length ? av(mit.map(([, f]) => av(felder[f]))) : null, spy: m.spy[h1], titel: n, wechsel: kosten } : null); alt = neu;
  }
  return aus;
}
export function mess(paare) {
  const T = (f) => { const x = tWert(paare.filter((q) => f(q[0])).map((q) => q[1]), 1); return { jahr: x.mittel === null ? null : x.mittel * 12, t: x.t, monate: x.monate }; }, J = [...new Set(paare.map((x) => x[0].slice(0, 4)))], jj = Object.fromEntries(J.map((y) => [y, +(av(paare.filter((x) => x[0].startsWith(y)).map((x) => x[1])) * 12).toFixed(4)]));
  return { ...T(() => true), p: blockP(paare.map((x) => x[1]), 6), bis2017: T((d) => d < "2018"), ab2018: T((d) => d >= "2018"), jahre: J.length, jahreVorn: Object.values(jj).filter((x) => x > 0).length, jeJahr: jj };
}
const kurve = (r) => { let w = 1, hoch = 1, tief = 0; for (const x of r) { w *= 1 + x; hoch = Math.max(hoch, w); tief = Math.min(tief, w / hoch - 1); } return { jahr: r.length ? w ** (12 / r.length) - 1 : null, tiefsterRueckgang: tief }; };
export function pruefen(t, sage) {
  const aus = [], { monate } = t.meta;
  for (const [bereich, band] of Object.entries(BEREICHE)) {
    const rang = new Float32Array(t.meta.N).fill(NaN); let o = 0;
    for (const m of monate) { const ix = []; for (let r = o; r < o + m.n; r++) if (ok(sage[r])) ix.push(r); const b = ix.filter((r) => t.rang[r] >= band[0] && t.rang[r] <= band[1]).map((r) => sage[r]).sort((x, y) => x - y); if (b.length >= 50) for (const r of ix) { let lo = 0, hi = b.length; while (lo < hi) { const c = (lo + hi) >> 1; if (b[c] < sage[r]) lo = c + 1; else hi = c; } rang[r] = lo / b.length; } o += m.n; }
    const bericht = depot(t, rang, null, "bericht", band);
    for (const [name, regel] of Object.entries(REGELN)) {
      const d = depot(t, rang, regel, "beides", band), nurKurs = depot(t, rang, regel, "kurs", band), gut = d.filter((x) => x && x.gleichSchwankend !== null && x.spy !== null), gegen = (f) => mess(gut.map((x) => [x.monat, x.netto - f(x)])), zwilling = (q) => mess(d.map((x, i) => (x && q[i] ? [x.monat, x.netto - q[i].netto] : null)).filter(Boolean));
      const z = { bereich, regel: name, titelImMittel: av(gut.map((x) => x.titel)), gegenAlle: gegen((x) => x.alle), gegenGleichSchwankende: gegen((x) => x.gleichSchwankend), gegenSpy: gegen((x) => x.spy), gegenKursAllein: zwilling(nurKurs), gegenBerichtAllein: zwilling(bericht), depot: kurve(gut.map((x) => x.netto)), alle: kurve(gut.map((x) => x.alle)), spy: kurve(gut.map((x) => x.spy)) };
      const fest = (m) => m.t >= 2 && m.p * VERSUCHE < 0.05 && m.bis2017.jahr > 0 && m.ab2018.jahr > 0 && m.jahreVorn >= 0.6 * m.jahre;
      z.bestanden = !!(gut.length >= 60 && fest(z.gegenAlle) && fest(z.gegenGleichSchwankende) && z.gegenKursAllein.jahr > 0 && z.gegenKursAllein.bis2017.jahr > 0 && z.gegenKursAllein.ab2018.jahr > 0); aus.push(z);
    }
  }
  return aus;
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), t = lesen(arg("tafel")), r = pruefen(t, vorhersage(t));
  fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-kombi-1", label: "Forschung, nicht zertifiziert", versuche: VERSUCHE, ergebnis: r }, null, 1));
  for (const x of r) console.log("KOMBI " + JSON.stringify(x));
}
