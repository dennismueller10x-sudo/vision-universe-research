#!/usr/bin/env node
/* Grosssuche Berichte, Teil 10 (Folgetest L): Bericht sagt, wessen Geschaeft waechst; Kurs sagt, wann der Markt es merkt. Forschung, nicht zertifiziert.
   Protokoll: PROTOKOLL.md. Vorhersage nur aus Berichten und Zahlen (kein Kurs), je Pruefjahr aus Monaten gelernt, deren Ergebnis schon bekannt war.
   Monatliches Depot mit Kauf- und Verkaufsregel statt fester Haltedauer; gleich gewichtet, Kosten je Wechsel.
   Aufruf: kombi.mjs --tafel=<ordner> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { lesen } from "./tafel.mjs";
import { ridge, satz } from "./ki.mjs";
import { tWert, blockP, partner, branchen } from "./suche.mjs";
import { fitGBM, predict } from "../../technical/ki-engine/gbm.mjs";
const { securityIdForTicker } = createRequire(import.meta.url)("../../../core/identity.js");
const ok = (x) => x === x && x !== undefined, av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const BEREICHE = Object.freeze({ "Rang 1 bis 1.000": [1, 1000], "Rang 1.001 bis 2.000": [1001, 2000] });
/* g = Rang der Vorhersage im Bereich (0 bis 1); w(k) = Rang eines Kursmerkmals. rein = kaufen, raus = verkaufen. Fehlt ein Kursmerkmal, wird weder gekauft noch deswegen verkauft. */
export const REGELN = Object.freeze({
  "L1 Kurs dreht mit": { kurs: { rein: (w) => w("rs3") >= 0.5 && w("rs6") >= 0.5, raus: (w) => w("rs6") < 0.3 } },
  "L2 Markt reagiert auf die Meldung": { kurs: { rein: (w) => w("reaktion") >= 0.8, raus: (w) => w("reaktion") < 0.5 } },
  "L3 noch nicht eingepreist": { kurs: { rein: (w) => w("geschaeftVorKurs1") >= 0.5 && w("rs3") >= 0.5, raus: (w) => w("rs3") < 0.2 } },
});
export const REIN = 0.8, RAUS = 0.5, VERSUCHE = Object.keys(REGELN).length * Object.keys(BEREICHE).length;
export function vorhersage(t, { baeume = 150, ab = 2013, h = 12, ziele = ["ttmUmsatz1", "ttmOp1"], minLern = 5000, saat = 0, mitModell = null } = {}) {
  const { K, N, monate, spalten } = t.meta, F = satz(t.meta, "berichte"), start = []; let o = 0; for (const m of monate) { start.push(o); o += m.n; }
  const zeile = monate.map((m, e) => { const q = new Map(); for (let r = start[e]; r < start[e] + m.n; r++) q.set(t.S[r], r); return q; }), jahr = (e) => +monate[e].date.slice(0, 4), X = (r) => Float32Array.from(F, ([, j]) => t.P[r * K + j]), aus = new Float32Array(N).fill(NaN);
  for (const y of [...new Set(monate.map((_, e) => jahr(e)))].filter((q) => q >= ab)) {
    const erster = monate.findIndex((_, e) => jahr(e) === y), test = []; monate.forEach((m, e) => { if (jahr(e) === y) for (let r = start[e]; r < start[e] + m.n; r++) test.push(r); }); const summe = new Float64Array(test.length), modelle = []; let da = 0;
    for (const z of ziele) {
      const jz = spalten.indexOf(z), L = [], Y = []; if (jz < 0) throw new Error("Merkmal fehlt: " + z);
      for (let e = 0; e + h <= erster; e++) for (let r = start[e]; r < start[e] + monate[e].n; r++) { const q = zeile[e + h].get(t.S[r]), d = q === undefined ? NaN : t.P[q * K + jz]; if (ok(d)) { L.push(X(r)); Y.push(d); } }
      if (L.length < minLern) continue; da++; const a = ridge(L, Y), b = fitGBM(L, Y, { trees: baeume, depth: 4, lr: 0.05, seed: y + saat }); test.forEach((r, i) => { const x = X(r); summe[i] += a.sage(x) + predict(b, x); }); if (mitModell) modelle.push((x) => a.sage(x) + predict(b, x));
    }
    /* Ohne eigene Zahlen (kein gemeldetes Wachstum) keine Vorhersage. */
    if (da === ziele.length) test.forEach((r, i) => { if (ziele.some((z) => ok(t.P[r * K + spalten.indexOf(z)]))) aus[r] = summe[i]; });
    if (mitModell && da === ziele.length) mitModell({ jahr: y, F: F.map(([k]) => k), X, aus, sage: (x) => modelle.reduce((q, f) => q + f(x), 0) });
  }
  return aus;
}
/** Depot je Monat: haelt bis zur Verkaufsregel. art: "beides", "kurs" (ohne Vorhersage) oder "bericht" (ohne Kurs). Kosten: halber Wechsel bei Kauf und bei Verkauf. */
export function depot(t, rang, regel, art, [von, bis], { rein: REIN_ = REIN, raus: RAUS_ = RAUS, kosten: kf = 1, verzug = 0, feld = null, hoechstens = 0, plaetze = 0, wer = null, sperre = null } = {}) {
  const { K, monate, spalten } = t.meta, H = t.meta.horizonte.length, h1 = t.meta.horizonte.indexOf(1), J = Object.fromEntries(spalten.map((k, j) => [k, j])), jv = J.lowVol, aus = [], warte = []; let o = 0, alt = new Map(), depotStand = null;
  for (const m of monate) {
    const zweig = new Map(); let neu = new Map(); const alle = [], felder = Array.from({ length: 5 }, () => []), gewaehlt = []; let kosten = 0, bereit = false;
    for (let r = o; r < o + m.n; r++) {
      const w = (k) => t.P[r * K + J[k]], g = rang[r], s = t.S[r], x = t.R[r * H + h1], im = t.rang[r] >= von && t.rang[r] <= bis; if (ok(g)) bereit = true;
      const v = t.P[r * K + jv], f = ok(v) ? Math.min(4, Math.floor(v * 5)) : -1; if (im && ok(x)) { alle.push(x); if (f >= 0) felder[f].push(x); if (feld && feld[s] >= 0) (zweig.get(feld[s]) || zweig.set(feld[s], []).get(feld[s])).push(x); }
      if (art !== "kurs" && !ok(g)) continue;
      const rein = im && (art === "kurs" || g >= REIN_) && (art === "bericht" || regel.kurs.rein(w)), raus = regel?.raus ? regel.raus(g, w) || t.rang[r] > 2000 : (art !== "kurs" && g < RAUS_) || (art !== "bericht" && regel.kurs.raus(w)) || t.rang[r] > 2000 || (sperre !== null && sperre(r, m.date));
      if (alt.has(s) ? !raus : rein && !raus) neu.set(s, t.bps[r] / 1e4);
    }
    /* hoechstens: nur die besten Vorhersagen des Monats. verzug: Kauf und Verkauf erst so viele Monate nach dem Signal. */
    const zeile = new Map(); for (let r = o; r < o + m.n; r++) zeile.set(t.S[r], r);
    if (hoechstens && neu.size > hoechstens) neu = new Map([...neu].sort((a, b) => rang[zeile.get(b[0])] - rang[zeile.get(a[0])]).slice(0, hoechstens));
    /* plaetze: so viele Titel hoechstens; Gehaltenes bleibt bis zur Verkaufsregel, freie Plaetze gehen an die besten Vorhersagen. */
    if (plaetze && neu.size > plaetze) { const halt = [...neu].filter(([s]) => alt.has(s)), frei = [...neu].filter(([s]) => !alt.has(s)).sort((a, b) => rang[zeile.get(b[0])] - rang[zeile.get(a[0])]); neu = new Map([...halt, ...frei].slice(0, plaetze)); }
    const regelStand = neu; if (verzug) { warte.push(neu); neu = warte.length > verzug ? new Map([...warte.shift()].filter(([s]) => zeile.has(s))) : new Map(); }
    const vorher = verzug ? (depotStand || new Map()) : alt; for (const [s, b] of neu) { if (!vorher.has(s)) kosten += b * kf; const r = zeile.get(s), x = t.R[r * H + h1], v = t.P[r * K + jv]; if (ok(x)) gewaehlt.push([x, ok(v) ? Math.min(4, Math.floor(v * 5)) : -1, feld ? feld[s] : -1]); }
    for (const [s, b] of vorher) if (!neu.has(s)) kosten += b * kf;
    depotStand = neu; if (wer) wer.push(new Set(neu.keys())); if (bereit) aus.stand = { monat: m.date, halten: [...neu.keys()], neu: [...neu.keys()].filter((s) => !vorher.has(s)) };
    o += m.n; if (!bereit) { alt = new Map(); depotStand = null; warte.length = 0; aus.push(null); continue; }
    const n = gewaehlt.length, netto = n ? av(gewaehlt.map((x) => x[0])) - kosten / Math.max(1, neu.size) : null, mit = gewaehlt.filter((x) => x[1] >= 0);
    aus.push(n >= (hoechstens || plaetze ? 3 : 10) && alle.length >= 100 ? { monat: m.date, netto, alle: av(alle), gleichSchwankend: mit.length ? av(mit.map(([, f]) => av(felder[f]))) : null, spy: m.spy[h1], branche: (() => { const b = gewaehlt.filter((x) => zweig.get(x[2])?.length >= 5); return b.length >= 10 ? av(b.map((x) => x[0] - av(zweig.get(x[2])))) - kosten / Math.max(1, neu.size) : null; })(), titel: n, wechsel: kosten, neu: [...neu.keys()].filter((s) => !vorher.has(s)).length } : null); alt = regelStand;
  }
  return aus;
}
export function mess(paare) {
  const T = (f) => { const x = tWert(paare.filter((q) => f(q[0])).map((q) => q[1]), 1); return { jahr: x.mittel === null ? null : x.mittel * 12, t: x.t, monate: x.monate }; }, J = [...new Set(paare.map((x) => x[0].slice(0, 4)))], jj = Object.fromEntries(J.map((y) => [y, +(av(paare.filter((x) => x[0].startsWith(y)).map((x) => x[1])) * 12).toFixed(4)]));
  return { ...T(() => true), p: blockP(paare.map((x) => x[1]), 6), bis2017: T((d) => d < "2018"), ab2018: T((d) => d >= "2018"), jahre: J.length, jahreVorn: Object.values(jj).filter((x) => x > 0).length, jeJahr: jj };
}
export const kurve = (r) => { let w = 1, hoch = 1, tief = 0; for (const x of r) { w *= 1 + x; hoch = Math.max(hoch, w); tief = Math.min(tief, w / hoch - 1); } return { jahr: r.length ? w ** (12 / r.length) - 1 : null, tiefsterRueckgang: tief }; };
/** Rang der Vorhersage gegen alle Titel des Bereichs im selben Monat. */
export function rangIm(t, sage, band) {
  const { monate } = t.meta, rang = new Float32Array(t.meta.N).fill(NaN); let o = 0;
  for (const m of monate) { const ix = []; for (let r = o; r < o + m.n; r++) if (ok(sage[r])) ix.push(r); const b = ix.filter((r) => t.rang[r] >= band[0] && t.rang[r] <= band[1]).map((r) => sage[r]).sort((x, y) => x - y); if (b.length >= 50) for (const r of ix) { let lo = 0, hi = b.length; while (lo < hi) { const c = (lo + hi) >> 1; if (b[c] < sage[r]) lo = c + 1; else hi = c; } rang[r] = lo / b.length; } o += m.n; }
  return rang;
}
export function pruefen(t, sage) {
  const aus = [];
  for (const [bereich, band] of Object.entries(BEREICHE)) {
    const rang = rangIm(t, sage, band);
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
/** Folgetest P: Gewinner laufen lassen. Kauf wie L1, spaeterer Verkauf; verglichen auch mit L1 selbst. Gezaehlt werden alle acht Versuche der Reihe. */
export const LAUFEN = Object.freeze({
  "P1 starker Bericht haelt": { ...REGELN["L1 Kurs dreht mit"], raus: (g, w) => g < RAUS || (g < REIN && REGELN["L1 Kurs dreht mit"].kurs.raus(w)) },
  "P2 nur der Bericht verkauft": { ...REGELN["L1 Kurs dreht mit"], raus: (g) => g < RAUS },
});
export function laufen(t, sage, band = [1, 1000]) {
  const rang = rangIm(t, sage, band), L1 = REGELN["L1 Kurs dreht mit"], alt = depot(t, rang, L1, "beides", band), kursAllein = depot(t, rang, L1, "kurs", band), V = VERSUCHE + Object.keys(LAUFEN).length;
  return Object.entries(LAUFEN).map(([name, regel]) => {
    const d = depot(t, rang, regel, "beides", band), gut = d.filter((x) => x && x.gleichSchwankend !== null && x.spy !== null), gegen = (f) => mess(gut.map((x) => [x.monat, x.netto - f(x)])), paar = (q) => mess(d.map((x, i) => (x && q[i] ? [x.monat, x.netto - q[i].netto] : null)).filter(Boolean));
    const z = { regel: name, titelImMittel: av(gut.map((x) => x.titel)), kaeufeJeJahr: av(gut.map((x) => x.neu)) * 12, gegenAlle: gegen((x) => x.alle), gegenGleichSchwankende: gegen((x) => x.gleichSchwankend), gegenSpy: gegen((x) => x.spy), gegenL1: paar(alt), gegenKursAllein: paar(kursAllein), depot: kurve(gut.map((x) => x.netto)) };
    const fest = (m) => m.t >= 2 && m.p * V < 0.05 && m.bis2017.jahr > 0 && m.ab2018.jahr > 0 && m.jahreVorn >= 0.6 * m.jahre, haelften = (m) => m.jahr > 0 && m.bis2017.jahr > 0 && m.ab2018.jahr > 0;
    return { ...z, bestanden: !!(gut.length >= 60 && fest(z.gegenAlle) && fest(z.gegenGleichSchwankende) && haelften(z.gegenKursAllein) && haelften(z.gegenL1)) };
  });
}
/** Folgetest N: Haerteprobe fuer L1 im Bereich, in dem sie bestanden hat. */
export function haerte(t, sagen, { zufaelle = 199, band = [1, 1000] } = {}) {
  const L1 = REGELN["L1 Kurs dreht mit"], rang = rangIm(t, sagen[0], band), kurs = depot(t, rang, L1, "kurs", band), feld = t.meta.sic ? branchen(t) : null, { K, spalten, N } = t.meta;
  const gegen = (d, f) => mess(d.filter((x) => x && f(x) !== null).map((x) => [x.monat, f(x) === undefined ? NaN : x.netto - f(x)])), wild = (d) => gegen(d, (x) => x.gleichSchwankend), paar = (d, q) => mess(d.map((x, i) => (x && q[i] ? [x.monat, x.netto - q[i].netto] : null)).filter(Boolean)), D = (o = {}, r = rang, regel = L1) => depot(t, r, regel, "beides", band, { feld, ...o });
  const haupt = D(), echt = paar(haupt, kurs).jahr, los = [];
  for (let k = 1; k <= zufaelle; k++) { const p = partner(t, k, band[1], band[0]), q = Float32Array.from({ length: N }, (_, i) => rang[p[i]]); los.push(paar(D({}, q), kurs).jahr); }
  const nachbarn = []; for (const rein of [0.7, 0.8, 0.9]) for (const raus of [0.4, 0.5, 0.6]) for (const ks of [0.4, 0.5, 0.6]) { const m = wild(D({ rein, raus }, rang, { kurs: { rein: (w) => w("rs3") >= ks && w("rs6") >= ks, raus: L1.kurs.raus } })); nachbarn.push({ rein, raus, kurs: ks, jahr: m.jahr, t: m.t }); }
  /* Reicht schon das gemeldete Wachstum statt der Vorhersage? */
  const heute = Float32Array.from({ length: N }, (_, i) => t.P[i * K + spalten.indexOf("ttmUmsatz1")] + t.P[i * K + spalten.indexOf("ttmOp1")]), gemeldet = D({}, rangIm(t, heute, band)), br = haupt.filter((x) => x && x.branche !== null).map((x) => [x.monat, x.branche]);
  const jahre = haupt.filter(Boolean).length / 12, r = { haupt: wild(haupt), zufall: { echt, mittel: av(los), hoechster: Math.max(...los), p: (1 + los.filter((x) => x >= echt).length) / (1 + los.length) }, nachbarn, dreifacheKosten: wild(D({ kosten: 3 })), andereSaat: sagen.slice(1).map((s) => wild(D({}, rangIm(t, s, band)))), einMonatSpaeter: wild(D({ verzug: 1 })), eigeneBranche: br.length ? mess(br) : null, gegenGemeldetesWachstum: paar(haupt, gemeldet), beste25: { gegenGleichSchwankende: wild(D({ hoechstens: 25 })), gegenSpy: gegen(D({ hoechstens: 25 }), (x) => x.spy) }, kaeufeJeJahr: haupt.filter(Boolean).reduce((a, x) => a + x.neu, 0) / jahre, titel: av(haupt.filter(Boolean).map((x) => x.titel)) };
  const beide = (m) => !!m && m.jahr > 0 && m.bis2017.jahr > 0 && m.ab2018.jahr > 0;
  r.punkte = { zufall: r.zufall.p < 0.05, nachbarn: nachbarn.every((x) => x.jahr > 0) && nachbarn.map((x) => x.jahr).sort((a, b) => a - b)[13] >= r.haupt.jahr / 2, dreifacheKosten: beide(r.dreifacheKosten), andereSaat: r.andereSaat.length >= 3 && r.andereSaat.every((m) => beide(m) && m.t >= 2), einMonatSpaeter: beide(r.einMonatSpaeter) && r.einMonatSpaeter.t >= 1.5, eigeneBranche: beide(r.eigeneBranche) };
  r.bestanden = Object.values(r.punkte).every(Boolean); return r;
}
/** Beschreibend: Haette L1 die grossen Gewinner gekauft, wann, und wie viel vom Anstieg waere geblieben? akten = Kuerzel mit Monatsverlauf.
    Sprung = Titel (Rang 1 bis 1.000), der sich in den 24 Monaten ab hier mindestens verdreifacht; Gegenrechnung: mindestens halbiert. Je Titel hoechstens ein Sprung in 24 Monaten. */
export function faelle(t, sage, akten = [], band = [1, 1000], L1 = REGELN["L1 Kurs dreht mit"]) {
  const { K, monate, spalten, ids } = t.meta, H = t.meta.horizonte.length, h1 = t.meta.horizonte.indexOf(1), h24 = t.meta.horizonte.indexOf(24), rang = rangIm(t, sage, band), wer = [], kurs = [], j3 = spalten.indexOf("rs3"), j6 = spalten.indexOf("rs6"), start = []; let o = 0;
  depot(t, rang, L1, "beides", band, { wer }); depot(t, rang, REGELN["L1 Kurs dreht mit"], "kurs", band, { wer: kurs }); for (const m of monate) { start.push(o); o += m.n; }
  const zeile = monate.map((m, e) => { const q = new Map(); for (let r = start[e]; r < start[e] + m.n; r++) q.set(t.S[r], r); return q; }), ab = monate.findIndex((m, e) => { for (let r = start[e]; r < start[e] + m.n; r++) if (ok(rang[r])) return true; return false; }), rm = (e, s) => { const r = zeile[e]?.get(s), x = r === undefined ? NaN : t.R[r * H + h1]; return ok(x) ? x : 0; };
  /* Kaeufe eines Titels als Abschnitte [von, bis, Rendite]. */
  const abschnitte = (s, W = wer) => { const a = []; let v = null, g = 1; for (let e = ab; e <= monate.length; e++) { const h = e < monate.length && W[e].has(s); if (h) { if (v === null) { v = e; g = 1; } g *= 1 + rm(e, s); } else if (v !== null) { a.push({ kauf: monate[v].date, verkauf: e < monate.length ? monate[e].date : null, rendite: g - 1 }); v = null; } } return a; };
  const einzeln = akten.map((k) => { const s = ids.indexOf(k), r = zeile.map((q) => q.get(s)); if (s < 0) return { aktie: k, fehlt: true }; const da = r.findIndex((x) => x !== undefined); let alle = 1, dep = 1; for (let e = Math.max(ab, da); e < monate.length; e++) { alle *= 1 + rm(e, s); if (wer[e].has(s)) dep *= 1 + rm(e, s); }
    return { aktie: k, ersterMonat: monate[Math.max(ab, da)].date, monateGehalten: wer.filter((w) => w.has(s)).length, dauerhaftGehalten: alle - 1, mitRegel: dep - 1, kaeufe: abschnitte(s), verlauf: r.map((x, e) => (e < ab || x === undefined || e % 3 ? null : [monate[e].date.slice(0, 7), ok(rang[x]) ? +rang[x].toFixed(2) : null, +t.P[x * K + j3].toFixed(2), +t.P[x * K + j6].toFixed(2), wer[e].has(s) ? 1 : 0])).filter(Boolean) }; });
  const gruppe = (wahl, W = wer) => { const E = [], bis = new Map(); for (let e = ab; e + 24 < monate.length; e++) for (const [s, r] of zeile[e]) { const x = t.R[r * H + h24]; if (t.rang[r] < band[0] || t.rang[r] > band[1] || !ok(x) || !wahl(x) || bis.get(s) > e) continue; bis.set(s, e + 24); let erst = null, dep = 1, ganz = 1, mon = 0; for (let q = e; q < e + 24; q++) { ganz *= 1 + rm(q, s); if (W[q].has(s)) { if (erst === null) erst = q - e; dep *= 1 + rm(q, s); mon++; } } E.push({ aktie: ids[s], von: monate[e].date, faktor: 1 + x, erst, mon, dep: dep - 1, bisKauf: erst === null ? null : (() => { let g = 1; for (let q = e; q < e + erst; q++) g *= 1 + rm(q, s); return g - 1; })(), sage: erst === null ? (() => { let hoch = NaN, k = false; for (let q = e; q < e + 12; q++) { const y = zeile[q].get(s); if (y === undefined) continue; if (ok(rang[y])) hoch = ok(hoch) ? Math.max(hoch, rang[y]) : rang[y]; if (L1.kurs.rein((n) => t.P[y * K + spalten.indexOf(n)])) k = true; } return !ok(hoch) ? "keine Vorhersage" : hoch < REIN ? "Bericht zu schwach" : !k ? "Kurs zu schwach" : "nie beides zugleich"; })() : null }); }
    const g = E.filter((x) => x.erst !== null), med = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : null); return { anzahl: E.length, gekauft: g.length / Math.max(1, E.length), inDenErstenSechsMonaten: E.filter((x) => x.erst !== null && x.erst < 6).length / Math.max(1, E.length), monateBisKauf: med(g.map((x) => x.erst)), schonGestiegenBisKauf: med(g.map((x) => x.bisKauf)), gehaltenMonate: med(g.map((x) => x.mon)), renditeImDepot: { median: med(g.map((x) => x.dep)), mittel: av(g.map((x) => x.dep)) }, faktorMedian: med(E.map((x) => x.faktor)), gruendeVerpasst: E.reduce((a, x) => { if (x.sage) a[x.sage] = (a[x.sage] || 0) + 1; return a; }, {}), liste: E }; };
  const sprung = gruppe((x) => x >= 2), absturz = gruppe((x) => x <= -0.5), kurz = ({ liste, ...x }) => x, groesste = [...sprung.liste].sort((a, b) => b.faktor - a.faktor).slice(0, 40), alle = gruppe(() => true);
  return { einzeln, sprung: kurz(sprung), absturz: kurz(absturz), alleTitel: { anzahl: alle.anzahl, gekauft: alle.gekauft }, nurKurs: { sprung: kurz(gruppe((x) => x >= 2, kurs)), absturz: kurz(gruppe((x) => x <= -0.5, kurs)) }, groesste };
}
/** Mitlauf (Vorwaertstest) von L1: Liste zum letzten Monatsschluss, festgehalten, bevor die Renditen bekannt sind. */
export const FRIST = 10;
export function mitlaufStand(t, sage, erfasst, band = [1, 1000]) {
  const s = depot(t, rangIm(t, sage, band), REGELN["L1 Kurs dreht mit"], "beides", band).stand, id = (i) => t.meta.ids[i], letzter = t.meta.monate.at(-1).date; if (!s || s.monat !== letzter) throw new Error("Kein Depotstand zum letzten Monatsschluss " + letzter);
  const tage = Math.round((Date.parse(erfasst) - Date.parse(s.monat)) / 864e5); return { schema: "vu-mitlauf-1", regel: "L1 Kurs dreht mit", stichtag: s.monat, erfasst, gueltig: tage >= 0 && tage <= FRIST, halten: s.halten.map(id).sort(), neu: s.neu.map(id).sort() };
}
/** Auswertung der festgehaltenen Listen, sobald der Folgemonat vorbei ist; nur gueltige (rechtzeitig erfasste) Listen. */
export function mitlaufAuswertung(t, staende, band = [1, 1000]) {
  const H = t.meta.horizonte.length, h1 = t.meta.horizonte.indexOf(1), jv = t.meta.spalten.indexOf("lowVol"), K = t.meta.K, aus = []; let o = 0, alt = new Set();
  const je = new Map(staende.filter((s) => s.gueltig).map((s) => [s.stichtag, s]));
  for (const m of t.meta.monate) {
    const s = je.get(m.date); if (s && m.spy[h1] !== null) {
      const h = new Set(s.halten), alle = [], felder = Array.from({ length: 5 }, () => []), D = []; let k = 0;
      for (let r = o; r < o + m.n; r++) { const x = t.R[r * H + h1], v = t.P[r * K + jv], f = ok(v) ? Math.min(4, Math.floor(v * 5)) : -1, id = t.meta.ids[t.S[r]], da = h.has(id); if (da !== alt.has(id)) k += t.bps[r] / 1e4; if (!ok(x)) continue; if (t.rang[r] >= band[0] && t.rang[r] <= band[1]) { alle.push(x); if (f >= 0) felder[f].push(x); } if (da) D.push([x, f]); }
      aus.push({ monat: m.date, titel: D.length, netto: av(D.map((x) => x[0])) - k / Math.max(1, h.size), alle: av(alle), gleichSchwankend: av(D.filter((x) => x[1] >= 0).map((x) => av(felder[x[1]]))), spy: m.spy[h1] }); alt = h;
    }
    o += m.n;
  }
  return aus;
}
/** Berichts-Score (0 bis 100, Platz unter Rang 1 bis 1.000), Wenden und Folgetest Q; dazu die Monatswerte von L1. Vorgabe in PROTOKOLL.md. */
export const WENDE = Object.freeze({ hoch: 80, vorherUnter: 60, tief: 50, vorherAb: 80, monate: 6, sperre: 12 });
export const TREIBER = Object.freeze(["ttmUmsatz1", "ttmOp1", "umsatzSchub", "grossMargin", "netMargin", "roe", "fcfMargin", "fcfDelta", "vorauszahlung", "forschung", "investitionQuote", "aktienDelta", "neueRisiken", "last"]);
/* Warum sich der Score mit einem Bericht bewegt: Themen der Merkmale. Jedes Thema wird einzeln zwischen „vor dem Bericht“ und
   „nach dem Bericht“ getauscht, im selben Modell und gemessen in Plaetzen desselben Monats (Mittel aus Hin- und Ruecktausch).
   Was uebrig bleibt, sind andere Firmen, das jaehrlich neu gelernte Modell und das Zusammenspiel der Themen. */
export const THEMEN = Object.freeze({
  umsatz: ["umsatz", "umsatzSchub", "umsatzSchub4", "schubSerie", "umsatzWende", "rekordUmsatz", "umsatzUeberraschung", "ttmUmsatz1", "ttmUmsatz2", "revenueGrowthYoy", "revenueCagr3y"],
  gewinn: ["ttmOp1", "opDelta", "opDeltaSchub", "nettoDelta", "opHebel", "gewinnWende", "ersterGewinn", "opSerie", "gewinnwachstum", "epsUeberraschung", "saubererGewinn", "accrualsLow"],
  marge: ["grossMargin", "gpa", "netMargin", "roe", "bruttoDelta"], cashflow: ["fcfMargin", "fcfWende", "fcfDelta", "ruleOf40", "regel40"],
  auftraege: ["auftragsbestand", "auftragVorUmsatz", "vorauszahlung", "vorauszahlungVorUmsatz"], lager: ["lagerVorUmsatz", "forderungVorUmsatz"],
  investition: ["investition", "investitionQuote", "forschung", "forschungQuoteDelta", "assetGrowthLow"], bilanz: ["equityToAssets", "buyback", "aktienDelta", "schuldenDelta", "kasseDelta", "sbcQuote"],
  text: ["aehnlich", "aehnlichMda", "aehnlichRisiko", "neueRisiken", "last", "laenge", "zweifel", "schwaeche"] });
export const FAKTEN = Object.freeze(["umsatz", "bruttoDelta", "opDelta", "fcfDelta", "aktienDelta", "vorauszahlung"]);
/** Je Firma und Bericht: Einreichungstag, Stichtag, Plaetze je Thema, gemeldete Werte. Aufruf ueber mitModell von vorhersage. */
export function begruender(t, band = [1, 1000], nur = 3) {
  const { K, monate, spalten, stetig } = t.meta, start = []; let o = 0; for (const m of monate) { start.push(o); o += m.n; }
  const zeile = monate.map((m, e) => { const q = new Map(); for (let r = start[e]; r < start[e] + m.n; r++) q.set(t.S[r], r); return q; }), lebt = new Set(zeile.slice(-nur).flatMap((q) => [...q.keys()])), Z = stetig.length, jA = stetig.indexOf("alterMeldung"), jF = FAKTEN.map((k) => stetig.indexOf(k)), aus = new Map();
  const tag = (e, r) => { const a = jA < 0 ? NaN : t.roh[r * Z + jA]; return ok(a) ? new Date(Date.parse(monate[e].date) - Math.round(a) * 864e5).toISOString().slice(0, 10) : null; };
  const schritt = ({ jahr, F, X, aus: V, sage }) => {
    const themen = Object.entries(THEMEN).map(([k, l]) => [k, l.map((x) => F.indexOf(x)).filter((j) => j >= 0)]);
    monate.forEach((m, e) => {
      if (+m.date.slice(0, 4) !== jahr || !e) return; const L = []; for (let r = start[e]; r < start[e] + m.n; r++) if (ok(V[r]) && t.rang[r] >= band[0] && t.rang[r] <= band[1]) L.push(V[r]); L.sort((a, b) => a - b); if (L.length < 50) return;
      const platz = (v) => { let a = 0, b = L.length; while (a < b) { const c = (a + b) >> 1; if (L[c] < v) a = c + 1; else b = c; } return a / L.length * 100; };
      for (const [s, r] of zeile[e]) {
        if (!lebt.has(s) || !ok(V[r])) continue; const neu = tag(e, r); if (!neu) continue; let v = -1; for (let i = 1; i <= 3 && v < 0; i++) { const q = zeile[e - i]?.get(s); if (q !== undefined) v = q; }
        if (v < 0) continue; const alt = tag(monate.findIndex((_, i) => v >= start[i] && v < start[i] + monate[i].n), v); if (alt && Math.abs(Date.parse(neu) - Date.parse(alt)) < 20 * 864e5) continue;
        const x0 = X(v), x1 = X(r), p0 = platz(sage(x0)), p1 = platz(sage(x1)), g = {};
        for (const [k, js] of themen) { const a = Float32Array.from(x0), b = Float32Array.from(x1); for (const j of js) { a[j] = x1[j]; b[j] = x0[j]; } const d = Math.round((platz(sage(a)) - p0 + p1 - platz(sage(b))) / 2); if (Math.abs(d) >= 3) g[k] = d; }
        const w = jF.map((j) => { const x = j < 0 ? NaN : t.roh[r * Z + j]; return ok(x) ? Math.round(x * 1000) / 1000 : null; });
        (aus.get(s) || aus.set(s, []).get(s)).push([neu, m.date.slice(0, 7), g, w]);
      }
    });
  };
  return { schritt, berichte: aus };
}
/** Aufnahmen und Abgaben je Stichtag; der letzte Stichtag ist der heutige Bestand (die Kurve endet einen Monat davor). */
const wechselVon = (t, d, wer) => { const { monate, ids } = t.meta, L = monate.length - 1, k = (s) => ids[s]; return monate.map((m, i) => (d[i] || (i === L && wer[i].size) ? [m.date, [...wer[i]].filter((s) => !(i && wer[i - 1].has(s))).map(k).sort(), i ? [...wer[i - 1]].filter((s) => !wer[i].has(s)).map(k).sort() : []] : null)).filter(Boolean); };
const kurveVon = (t, d) => d.map((x, i) => x && [x.monat, t.meta.monate[i + 1]?.date ?? null, x.netto, x.alle, x.spy, x.titel]).filter(Boolean);
/** Die zehn hoechsten Scores aus L1, jeden Monat neu (Folgetest U, nur Anzeige neben dem Musterdepot). */
export function zehn(t, rang, band = [1, 1000]) { const wer = [], d = depot(t, rang, REGELN["L1 Kurs dreht mit"], "beides", band, { hoechstens: 10, wer }); return { kurve: kurveVon(t, d), wechsel: wechselVon(t, d, wer) }; }
/** Kurs-Teil von L1 am letzten Stichtag je Titel: 1 zieht mit, -1 zu schwach, 0 dazwischen. Massstab sind immer die 2.000 meistgehandelten (wie in der Tafel). */
export function kursStand(t) {
  const { K, monate, spalten, ids } = t.meta, m = monate.at(-1), o = monate.slice(0, -1).reduce((n, x) => n + x.n, 0), aus = new Map(), R = REGELN["L1 Kurs dreht mit"].kurs, J = Object.fromEntries(["rs3", "rs6"].map((k) => [k, spalten.indexOf(k)]));
  const ref = Object.fromEntries(Object.entries(J).map(([k, j]) => { const v = []; for (let r = o; r < o + m.n; r++) if (t.rang[r] <= 2000 && ok(t.P[r * K + j])) v.push(t.P[r * K + j]); return [k, v.sort((a, b) => a - b)]; }));
  for (let r = o; r < o + m.n; r++) { const w = (k) => { const v = t.P[r * K + J[k]], a = ref[k]; if (!ok(v)) return NaN; let lo = 0, hi = a.length; while (lo < hi) { const c = (lo + hi) >> 1; if (a[c] < v) lo = c + 1; else hi = c; } return a.length > 1 ? lo / (a.length - 1) : NaN; }; if (ok(w("rs6"))) aus.set(ids[t.S[r]], R.rein(w) ? 1 : R.raus(w) ? -1 : 0); }
  return aus;
}
export function produkt(t, sage, band = [1, 1000], gruende = null, pruefband = band) {
  const { K, monate, spalten, ids } = t.meta, H = t.meta.horizonte.length, h12 = t.meta.horizonte.indexOf(12), rang = rangIm(t, sage, band), reihe = new Map(), start = []; let o = 0; for (const m of monate) { start.push(o); o += m.n; }
  const zeile = monate.map((m, e) => { const q = new Map(); for (let r = start[e]; r < start[e] + m.n; r++) q.set(t.S[r], r); return q; }), jz = ["ttmUmsatz1", "ttmOp1"].map((k) => spalten.indexOf(k));
  const spaeter = (e, s) => { const r = zeile[e + 12]?.get(s); if (r === undefined) return NaN; const w = jz.map((j) => t.P[r * K + j]).filter(ok); return w.length ? av(w) : NaN; };
  monate.forEach((m, e) => { for (const [s, r] of zeile[e]) if (ok(rang[r])) (reihe.get(s) || reihe.set(s, new Map()).get(s)).set(e, Math.round(rang[r] * 100)); });
  const wenden = [], W = WENDE; for (const [s, q] of reihe) { let sh = -99, st = -99; for (const [e, x] of [...q].sort((a, b) => a[0] - b[0])) { const v = []; for (let i = 1; i <= W.monate; i++) if (q.has(e - i)) v.push(q.get(e - i)); if (!v.length) continue; if (x >= W.hoch && v.some((y) => y < W.vorherUnter) && e - sh >= W.sperre) { wenden.push([s, e, 1]); sh = e; } if (x < W.tief && v.some((y) => y >= W.vorherAb) && e - st >= W.sperre) { wenden.push([s, e, -1]); st = e; } } }
  const pruefung = (wahl) => {
  const imBand = (e, s) => { const r = zeile[e].get(s); return wahl(t.rang[r], s); }, jahr = (e) => +monate[e].date.slice(0, 4), stufen = {}, je = new Map();
  monate.forEach((m, e) => { for (const [s, r] of zeile[e]) { const x = reihe.get(s)?.get(e); if (x === undefined || !imBand(e, s)) continue; const g = spaeter(e, s), y = t.R[r * H + h12]; const a = je.get(e) || je.set(e, { g: [], y: [] }).get(e); if (ok(g)) { a.g.push(g); ((stufen[jahr(e)] ||= [[], [], [], [], []])[Math.min(4, Math.floor(x / 20))]).push(g); } if (ok(y)) a.y.push(y); } });
  const stufe = (f) => [0, 1, 2, 3, 4].map((i) => av(Object.entries(stufen).filter(([j]) => f(+j)).map(([, z]) => av(z[i])).filter(ok))), jahre = Object.fromEntries(Object.entries(stufen).map(([j, z]) => [j, z.map(av)]));
  const nach = (d) => { const g = [], y = [], je2 = {}; for (const [s, e, q] of wenden) { if (q !== d || !imBand(e, s) || !je.has(e)) continue; const a = spaeter(e, s), b = t.R[zeile[e].get(s) * H + h12]; if (ok(a)) g.push(a - av(je.get(e).g)); if (ok(b)) { const v = b - av(je.get(e).y); y.push(v); (je2[jahr(e)] ||= []).push(v); } } const med = [...y].sort((a, b) => a - b)[y.length >> 1] ?? null; return { ereignisse: g.length, wachstumGegenAlle: av(g), renditeGegenAlle: av(y), renditeMedian: med, vorn: y.filter((v) => v > 0).length / Math.max(1, y.length), jeJahr: Object.fromEntries(Object.entries(je2).map(([j, v]) => [j, [v.length, av(v)]])) }; };
  const steigt = (a) => a.every((x, i) => i === 0 || x > a[i - 1]), q = { stufen: stufe(() => true), bis2017: stufe((j) => j <= 2017), ab2018: stufe((j) => j >= 2018), jahre, hoch: nach(1), runter: nach(-1) };
  q.bestanden = steigt(q.stufen) && steigt(q.bis2017) && steigt(q.ab2018) && Object.values(jahre).every((z) => z[4] > z[0]) && q.hoch.wachstumGegenAlle > 0 && q.runter.wachstumGegenAlle < 0;
  return q; }, q = pruefung((r) => r >= pruefband[0] && r <= pruefband[1]);
  const tr = TREIBER.filter((k) => spalten.includes(k)), wert = (r) => (r === undefined ? null : tr.map((k) => { const x = t.P[r * K + spalten.indexOf(k)]; return ok(x) ? Math.round(x * 100) : null; })), L = monate.length - 1, wer = [];
  const d = depot(t, rang, REGELN["L1 Kurs dreht mit"], "beides", band, { wer }), firmen = {};
  for (const [s, m] of reihe) { const e = Math.max(...m.keys()); if (L - e > 2) continue; const ab = Math.min(...m.keys()), w = wenden.filter((x) => x[0] === s); firmen[ids[s]] = { ab: monate[ab].date.slice(0, 7), score: Array.from({ length: e - ab + 1 }, (_, i) => m.get(ab + i) ?? null), wenden: w.map(([, x, r]) => [monate[x].date.slice(0, 7), r]), jetzt: wert(zeile[e].get(s)), vorJahr: wert(zeile[e - 12]?.get(s)), ...(gruende?.get(s) ? { berichte: gruende.get(s) } : {}), depot: wer.map((x, i) => (x.has(s) ? i : -1)).filter((i) => i >= 0 && !wer[i - 1]?.has(s)).map((i) => { let k = i; while (k < wer.length && wer[k].has(s)) k++; return [monate[i].date, k < wer.length ? monate[k].date : null]; }) }; }
  const stand = kursStand(t); for (const [k, f] of Object.entries(firmen)) if (stand.has(k)) f.kurs = stand.get(k);
  /* Folgetest V: neu aufgenommene Firmengruppen der breiten Tafel einzeln; kleine Gruppen, daher die dort festgelegte Regel. Ohne Bestehen kein Score. */
  const gruppen = {}; if (t.meta.gruppe) for (const g of new Set(t.meta.gruppe.filter(Boolean))) { const e = pruefung((_, s) => t.meta.gruppe[s] === g), S = e.stufen, J = Object.values(e.jahre).filter((z) => z[0] !== null && z[4] !== null); e.bestanden = S[4] > S[0] && e.bis2017[4] > e.bis2017[0] && e.ab2018[4] > e.ab2018[0] && S.slice(1).filter((x, i) => x > S[i]).length >= 3 && J.length >= 6 && J.filter((z) => z[4] > z[0]).length >= 0.8 * J.length && e.hoch.wachstumGegenAlle > 0; gruppen[g] = e; if (!e.bestanden) for (const s of reihe.keys()) if (t.meta.gruppe[s] === g) delete firmen[ids[s]]; }
  return { schema: "vu-berichts-score-1", ...(t.meta.gruppe ? { gruppen } : {}), label: "Forschung, nicht zertifiziert", stand: monate[L].date, treiber: tr, fakten: FAKTEN, spalten, test: q, kurve: kurveVon(t, d), wechsel: wechselVon(t, d, wer), zehn: zehn(t, rang, band), firmen };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), t = lesen(arg("tafel"));
  if (arg("mitlauf")) {
    /* --mitlauf=<ordner>: fruehere Listen als *.json; die neue Liste kommt dazu, eine vorhandene wird nie ueberschrieben. Ausgabe ohne Kuerzel. */
    const dir = arg("mitlauf"); fs.mkdirSync(dir, { recursive: true }); const neu = mitlaufStand(t, vorhersage(t, { ab: +t.meta.monate.at(-1).date.slice(0, 4) - 3 }), new Date().toISOString().slice(0, 10)), f = path.join(dir, neu.stichtag + ".json"), da = fs.existsSync(f); if (!da) fs.writeFileSync(f, JSON.stringify(neu));
    const L = fs.readdirSync(dir).filter((x) => /^\d{4}-\d\d-\d\d\.json$/.test(x)).sort().map((x) => JSON.parse(fs.readFileSync(path.join(dir, x), "utf8"))), e = mitlaufAuswertung(t, L), k = L.at(-1);
    fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-mitlauf-auswertung-1", label: "Forschung, nicht zertifiziert", monate: e }, null, 1));
    console.log("MITLAUF " + JSON.stringify({ stichtag: neu.stichtag, neuErfasst: !da, gueltig: k.gueltig, titel: k.halten.length, kaeufe: k.neu.length, sha256: crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"), listen: L.length, monate: e })); process.exit(0);
  }
  /* --breit=1 mit der breiten Tafel: Score fuer die uebrigen Firmen, eigenes Modell, Massstab weiter die 1.000 meistgehandelten; geprueft ab Rang 2.001 (Folgetest T). */
  if (arg("breit")) {
    if (!t.meta.breit) throw new Error("Breite Tafel erwartet"); const g = begruender(t), { schema, label, stand, treiber, fakten, test, gruppen, firmen } = produkt(t, vorhersage(t, { mitModell: g.schritt }), undefined, g.berichte, [2001, 1e9]);
    for (const f of Object.values(firmen)) f.depot = []; fs.writeFileSync(arg("out"), JSON.stringify({ schema, label, breit: true, stand, treiber, fakten, test, gruppen, firmen })); console.log("BREIT " + JSON.stringify({ stand, firmen: Object.keys(firmen).length, test, gruppen })); process.exit(0);
  }
  if (arg("produkt")) { const g = begruender(t), p = produkt(t, vorhersage(t, { mitModell: g.schritt }), undefined, g.berichte); fs.writeFileSync(arg("out"), JSON.stringify(p)); console.log("PRODUKT " + JSON.stringify({ stand: p.stand, firmen: Object.keys(p.firmen).length, berichte: Object.values(p.firmen).reduce((n, f) => n + (f.berichte?.length || 0), 0), monate: p.kurve.length, test: p.test })); process.exit(0); }
  if (arg("laufen")) {
    const v = vorhersage(t), e = laufen(t, v), f = Object.fromEntries(Object.entries(LAUFEN).map(([k, regel]) => { const x = faelle(t, v, ["NVDA", "PLTR", "TSLA"].map((x) => securityIdForTicker(x)), [1, 1000], regel); return [k, { einzeln: x.einzeln.map(({ verlauf, ...y }) => y), sprung: x.sprung, absturz: x.absturz }]; }));
    fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-kombi-laufen-1", label: "Forschung, nicht zertifiziert", ergebnis: e, faelle: f }, null, 1)); for (const x of e) console.log("LAUFEN " + JSON.stringify(x)); process.exit(0);
  }
  if (arg("faelle")) { const f = faelle(t, vorhersage(t), arg("faelle").split(",").map((x) => securityIdForTicker(x))); fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-kombi-faelle-1", label: "Forschung, nicht zertifiziert", ...f }, null, 1)); console.log("FAELLE geschrieben, Einzelwerte nur im Artefakt"); process.exit(0); }
  if (arg("haerte")) { const h = haerte(t, [0, 1000, 2000, 3000].map((saat) => vorhersage(t, { saat }))); fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-kombi-haerte-1", label: "Forschung, nicht zertifiziert", ...h }, null, 1)); console.log("HAERTE " + JSON.stringify(h)); process.exit(0); }
  const r = pruefen(t, vorhersage(t));
  fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-kombi-1", label: "Forschung, nicht zertifiziert", versuche: VERSUCHE, ergebnis: r }, null, 1));
  for (const x of r) console.log("KOMBI " + JSON.stringify(x));
}
