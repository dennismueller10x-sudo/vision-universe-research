#!/usr/bin/env node
/* Folgetest R: Hilft es der Regel L1, steigende Zinsen und einen steigenden Oelpreis zu beachten? Forschung, nicht zertifiziert.
   Festlegung vor dem ersten Lauf in PROTOKOLL.md. Eingabe: Tafel und Tagesreihen DGS2, DFF, DCOILWTICO (FRED, csv).
   Aufruf: makro.mjs --tafel=<ordner> --reihen=<ordner mit DGS2.csv, DFF.csv, DCOILWTICO.csv> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import { lesen } from "./tafel.mjs";
import { vorhersage, rangIm, depot, mess, REGELN } from "./kombi.mjs";
import { tWert } from "./suche.mjs";
const ok = (x) => x === x && x !== undefined && x !== null, L1 = REGELN["L1 Kurs dreht mit"];
export const SCHWELLE = Object.freeze({ zins: 0.5, oel: 0.25, monate: 6, fenster: 36, mindest: 24, schwach: 0.3, cashflow: 0.5 });
export const VERSUCHE_REIHE = 16, KOSTEN = 0.002;
export const csv = (text) => text.trim().split("\n").slice(1).map((z) => z.split(",")).filter((z) => z[1] && z[1] !== ".").map(([d, x]) => [d, +x]);
/** Letzter Wert VOR dem Stichtag (der Tageswert selbst erscheint erst am Folgetag). */
export function vor(reihe, tag) { let a = 0, b = reihe.length; while (a < b) { const c = (a + b) >> 1; if (reihe[c][0] < tag) a = c + 1; else b = c; } return a ? reihe[a - 1][1] : null; }
const zurueck = (tag, m) => { const d = new Date(tag.slice(0, 7) + "-15T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - m + 1); d.setUTCDate(1); return d.toISOString().slice(0, 10); };
/** Lage je Stichtag: zins = Rendite zweijaehriger US-Staatsanleihen in 6 Monaten um 0,5 Punkte hoeher; oel = Oelpreis in 6 Monaten um 25 % hoeher. */
export function lagen(tage, { dgs2, oel }) {
  return tage.map((t) => { const z = vor(dgs2, t), z0 = vor(dgs2, zurueck(t, SCHWELLE.monate)), o = vor(oel, t), o0 = vor(oel, zurueck(t, SCHWELLE.monate)); return { zins: ok(z) && ok(z0) && z - z0 >= SCHWELLE.zins, oel: o > 0 && o0 > 0 && o / o0 - 1 >= SCHWELLE.oel }; });
}
/** Empfindlichkeit je Zeile: wie lief die Aktie gegen alle, wenn der Makrowert stieg (nur vergangene Monate); als Rang je Monat, tief = leidet. */
export function empfindlich(t, tage, reihe, art) {
  const { monate, N } = t.meta, H = t.meta.horizonte.length, h1 = t.meta.horizonte.indexOf(1), start = []; let o = 0; for (const m of monate) { start.push(o); o += m.n; }
  const w = tage.map((d) => vor(reihe, d)), dx = w.map((x, i) => (i && ok(x) && ok(w[i - 1]) ? (art === "log" ? (x > 0 && w[i - 1] > 0 ? Math.log(x / w[i - 1]) : null) : x - w[i - 1]) : null));
  const je = new Map(), aus = new Float32Array(N).fill(NaN);
  monate.forEach((m, e) => {
    const L = [];
    for (let r = start[e]; r < start[e] + m.n; r++) { const q = (je.get(t.S[r]) || []).filter((x) => x[0] > e - SCHWELLE.fenster); if (q.length < SCHWELLE.mindest) continue; const mx = q.reduce((a, x) => a + x[1], 0) / q.length, my = q.reduce((a, x) => a + x[2], 0) / q.length; let xy = 0, xx = 0; for (const x of q) { xy += (x[1] - mx) * (x[2] - my); xx += (x[1] - mx) ** 2; } if (xx > 0) L.push([r, xy / xx]); }
    L.sort((a, b) => a[1] - b[1]).forEach(([r], i) => { aus[r] = L.length > 1 ? i / (L.length - 1) : 0.5; });
    /* Rendite e bis e+1 ist ab Stichtag e+1 bekannt, zusammen mit der Makroveraenderung desselben Monats. */
    if (e + 1 < monate.length && ok(dx[e + 1])) { let s = 0, n = 0; for (let r = start[e]; r < start[e] + m.n; r++) { const x = t.R[r * H + h1]; if (ok(x)) { s += x; n++; } } for (let r = start[e]; r < start[e] + m.n; r++) { const x = t.R[r * H + h1]; if (ok(x)) (je.get(t.S[r]) || je.set(t.S[r], []).get(t.S[r])).push([e + 1, dx[e + 1], x - s / n]); } }
  });
  return aus;
}
/** Umschalten: in der Lage nur zur Haelfte oder gar nicht im Depot, der Rest in Tagesgeld bzw. im S&P 500. */
export function umschalten(d, an, ziel, geld) { let alt = false; return d.map((x, i) => { if (!x || x.spy === null) return null; const k = an[i] !== alt ? (ziel === "geld" ? KOSTEN / 4 : KOSTEN) : 0; alt = an[i]; return { monat: x.monat, netto: (an[i] ? (ziel === "geld" ? (x.netto + geld[i]) / 2 : x.spy) : x.netto) - k }; }); }
const paar = (a, b) => a.map((x, i) => (x && b[i] ? [x.monat, x.netto - b[i].netto] : null)).filter(Boolean);
const bahn = (a) => { let w = 1, h = 1, tief = 0; const r = a.filter(Boolean); for (const x of r) { w *= 1 + x.netto; h = Math.max(h, w); tief = Math.min(tief, w / h - 1); } return { jahr: w ** (12 / r.length) - 1, tief, monate: r.length }; };
export function pruefen(t, sage, reihen, { band = [1, 1000], versatz = 199 } = {}) {
  const tage = t.meta.monate.map((m) => m.date), rang = rangIm(t, sage, band), J = t.meta.spalten.indexOf("fcfMargin"), K = t.meta.K, nr = new Map(tage.map((d, i) => [d, i]));
  const basis = depot(t, rang, L1, "beides", band), lage = lagen(tage, reihen), geld = tage.map((d) => (vor(reihen.dff, d) || 0) / 1200), M = tage.length, da = basis.map((x, i) => (x ? i : -1)).filter((i) => i >= 0), erst = da[0], n = da.length;
  const ez = empfindlich(t, tage, reihen.dgs2, "diff"), eo = empfindlich(t, tage, reihen.oel, "log"), an = (k) => lage.map((x) => (k === "beide" ? x.zins || x.oel : x[k]));
  const aktien = (schlecht) => (a) => depot(t, rang, L1, "beides", band, { sperre: (r, d) => a[nr.get(d)] && schlecht(r) });
  const V = {
    "R1 Zinsen steigen: halb Tagesgeld": ["zins", (a) => umschalten(basis, a, "geld", geld)],
    "R2 Zinsen steigen: S&P 500": ["zins", (a) => umschalten(basis, a, "spy", geld)],
    "R3 Oel steigt: halb Tagesgeld": ["oel", (a) => umschalten(basis, a, "geld", geld)],
    "R4 Oel steigt: S&P 500": ["oel", (a) => umschalten(basis, a, "spy", geld)],
    "R5 Zinsen oder Oel steigen: S&P 500": ["beide", (a) => umschalten(basis, a, "spy", geld)],
    "R6 Zinsen steigen: ohne zinsempfindliche Aktien": ["zins", aktien((r) => ez[r] < SCHWELLE.schwach)],
    "R7 Oel steigt: ohne oelempfindliche Aktien": ["oel", aktien((r) => eo[r] < SCHWELLE.schwach)],
    "R8 Zinsen steigen: nur mit starkem Cashflow": ["zins", aktien((r) => !(t.P[r * K + J] >= SCHWELLE.cashflow))],
  };
  const ergebnis = Object.entries(V).map(([name, [k, f]]) => {
    const a = an(k), v = f(a), p = paar(v, basis), m = mess(p), jahre = Object.values(m.jeJahr).filter((x) => x !== 0);
    /* Zufall: dieselbe Lage, um k Monate im Kreis verschoben (gleich viele, gleich lange Phasen). */
    const los = []; for (let q = 1; q <= Math.min(versatz, n - 1); q++) { const b = Array(M).fill(false); da.forEach((i, z) => { b[i] = a[da[(z + q) % n]]; }); los.push(mess(paar(f(b), basis)).jahr); }
    const z = { regel: name, monateInLage: da.filter((i) => a[i]).length, gegenL1: m, gegenSpy: mess(v.map((x, i) => (x && basis[i]?.spy != null ? [x.monat, x.netto - basis[i].spy] : null)).filter(Boolean)), bahn: bahn(v), zufallP: (1 + los.filter((x) => x >= m.jahr).length) / (1 + los.length) };
    z.bestanden = !!(m.t >= 2 && m.p * VERSUCHE_REIHE < 0.05 && m.bis2017.jahr > 0 && m.ab2018.jahr > 0 && jahre.filter((x) => x > 0).length >= 0.6 * jahre.length && z.zufallP < 0.05); return z;
  });
  const in_ = (k) => { const a = an(k), T = (f) => tWert(da.filter((i) => f(a[i]) && basis[i].spy !== null).map((i) => basis[i].netto - basis[i].spy), 1), x = T((q) => q), y = T((q) => !q); return { in: { jahr: x.mittel * 12, t: x.t, monate: x.monate }, sonst: { jahr: y.mittel * 12, t: y.t, monate: y.monate } }; };
  return { schema: "vu-makro-1", label: "Forschung, nicht zertifiziert", ab: tage[erst], versucheReihe: VERSUCHE_REIHE, basis: bahn(basis), l1GegenSpy: { zins: in_("zins"), oel: in_("oel") }, lagen: { zins: da.filter((i) => lage[i].zins).map((i) => tage[i].slice(0, 7)), oel: da.filter((i) => lage[i].oel).map((i) => tage[i].slice(0, 7)) }, ergebnis };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), t = lesen(arg("tafel")), l = (k) => csv(fs.readFileSync(path.join(arg("reihen"), k + ".csv"), "utf8"));
  const e = pruefen(t, vorhersage(t), { dgs2: l("DGS2"), dff: l("DFF"), oel: l("DCOILWTICO") });
  fs.writeFileSync(arg("out"), JSON.stringify(e, null, 1)); const { ergebnis, ...kopf } = e; console.log("MAKRO " + JSON.stringify(kopf)); for (const x of ergebnis) console.log("MAKRO " + JSON.stringify(x));
}
