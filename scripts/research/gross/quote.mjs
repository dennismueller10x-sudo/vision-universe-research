#!/usr/bin/env node
/* Folgetest S: Investitionsquote nach Makrolage. Auswahl am US-Markt 1965 bis 2012, Bestaetigung an L1 ab 2013. Forschung, nicht zertifiziert.
   Festlegung vor dem ersten Lauf in PROTOKOLL.md.
   Aufruf: quote.mjs --reihen=<ordner mit FRED-csv> --markt=<F-F_Research_Data_Factors.csv> --kombi=<kombi.json> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import { csv } from "./makro.mjs";
const plus = (m, k) => { const d = new Date(m + "-15T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + k); return d.toISOString().slice(0, 7); }, KOSTEN = 0.002;
export const monatlich = (text) => new Map(csv(text).map(([d, x]) => [d.slice(0, 7), x]));
/** French-Monatsdatei: Map Monat -> { markt, geld } als Dezimalzahl. */
export function markt(text) { const q = new Map(); for (const z of text.split(/\r?\n/)) { const m = /^\s*(\d{4})(\d\d)\s*,\s*(-?[\d.]+)\s*,[^,]*,[^,]*,\s*(-?[\d.]+)/.exec(z); if (m) q.set(m[1] + "-" + m[2], { markt: (+m[3] + +m[4]) / 100, geld: +m[4] / 100 }); } return q; }
/** Alarme am Ende von Monat m: Makrowerte bis m-1, Kurse bis m. */
export function zeichen(m, r, M) {
  const v = (k, n = 0) => r[k].get(plus(m, -1 - n)), mehr = (k, n, d) => v(k) - v(k, n) >= d - 1e-9, inf = (n) => v("CPIAUCSL", n) / v("CPIAUCSL", n + 12) - 1, u3 = (n) => (v("UNRATE", n) + v("UNRATE", n + 1) + v("UNRATE", n + 2)) / 3, spanne = (n) => v("BAA", n) - v("AAA", n);
  let w = 1, sum = 0; const kurs = []; for (let i = 9; i >= 0; i--) { w *= 1 + (M.get(plus(m, -i))?.markt ?? NaN); kurs.push(w); } for (const x of kurs) sum += x;
  return { S1: mehr("FEDFUNDS", 6, 0.5), S2: v("GS10") < v("TB3MS"), S3: spanne(0) - spanne(6) >= 0.2 - 1e-9, S4: u3(0) - Math.min(...Array.from({ length: 12 }, (_, i) => u3(i + 1))) >= 0.5 - 1e-9, S5: inf(0) - inf(12) >= 0.01, S6: mehr("GS10", 6, 0.5), S7: kurs[9] < sum / 10 };
}
export function quoten(z) {
  const n = ["S1", "S2", "S3", "S4", "S5", "S6"].filter((k) => z[k]).length, q = {}; for (const k of ["S1", "S2", "S3", "S4", "S5", "S6", "S7"]) q[k] = z[k] ? 0.5 : 1;
  q.S8 = n >= 3 ? 0.5 : n === 2 ? 0.75 : 1; q.S9 = z.S7 && n ? 0 : 1; return q;
}
export function mitQuote(reihe, quote) { let alt = 1; return reihe.map((x, i) => { const q = quote[i], k = Math.abs(q - alt) * KOSTEN; alt = q; return q * x.aktien + (1 - q) * x.geld - k; }); }
export function kennzahl(a, geld) {
  let w = 1, h = 1, tief = 0; for (const x of a) { w *= 1 + x; h = Math.max(h, w); tief = Math.min(tief, w / h - 1); }
  const u = a.map((x, i) => x - geld[i]), m = u.reduce((p, x) => p + x, 0) / u.length, s = Math.sqrt(u.reduce((p, x) => p + (x - m) ** 2, 0) / (u.length - 1)); return { jahr: w ** (12 / a.length) - 1, sharpe: (m / s) * Math.sqrt(12), tief };
}
export function auswerten(reihe, Q) {
  const geld = reihe.map((x) => x.geld), voll = kennzahl(reihe.map((x) => x.aktien), geld), n = reihe.length, aus = {};
  for (const k of Object.keys(Q[0])) {
    const q = Q.map((x) => x[k]), e = kennzahl(mitQuote(reihe, q), geld); let besser = 0, z = 0;
    for (let v = 1; v < n; v++) { const s = kennzahl(mitQuote(reihe, q.map((_, i) => q[(i + v) % n])), geld).sharpe; z++; if (s >= e.sharpe) besser++; }
    aus[k] = { ...e, imAlarm: q.filter((x) => x < 1).length / n, quote: q.reduce((p, x) => p + x, 0) / n, p: (1 + besser) / (1 + z) };
  }
  return { voll, regeln: aus };
}
export function holm(p) { const L = Object.entries(p).sort((a, b) => a[1] - b[1]), o = {}; let g = 0; L.forEach(([k, x], i) => { g = Math.max(g, Math.min(1, x * (L.length - i))); o[k] = g; }); return o; }
export function pruefen(r, M, kurve) {
  const monate = [...M.keys()].filter((m) => m >= "1965-01" && m <= "2012-12"), teil = (f) => { const L = monate.filter(f); return auswerten(L.map((m) => ({ aktien: M.get(m).markt, geld: M.get(m).geld })), L.map((m) => quoten(zeichen(plus(m, -1), r, M)))); };
  const eins = teil(() => true), a = teil((m) => m <= "1988-12"), b = teil((m) => m >= "1989-01"), h = holm(Object.fromEntries(Object.entries(eins.regeln).map(([k, x]) => [k, x.p])));
  for (const [k, x] of Object.entries(eins.regeln)) { x.pHolm = h[k]; x.haelften = [a.regeln[k].sharpe - a.voll.sharpe, b.regeln[k].sharpe - b.voll.sharpe]; x.bestanden = x.jahr > eins.voll.jahr && x.sharpe > eins.voll.sharpe && x.haelften.every((y) => y > 0) && x.pHolm < 0.05; }
  /* L1: Rendite von Stichtag bis Stichtag, Monat = Monat des Endes. Fehlt der juengste French-Monat, gilt der S&P 500 aus der Kurve. */
  const M2 = new Map(M); for (const x of kurve) { const m = x[1].slice(0, 7); if (!M2.has(m)) M2.set(m, { markt: x[4], geld: (r.TB3MS.get(plus(m, -1)) || 0) / 1200 }); }
  const L = kurve.map((x) => ({ monat: x[1].slice(0, 7), aktien: x[2], geld: M2.get(x[1].slice(0, 7)).geld })), zwei = auswerten(L, L.map((x) => quoten(zeichen(plus(x.monat, -1), r, M2)))), spy = kennzahl(kurve.map((x) => x[4]), L.map((x) => x.geld));
  for (const [k, x] of Object.entries(zwei.regeln)) x.bestanden = eins.regeln[k].bestanden && x.jahr > zwei.voll.jahr && x.sharpe > zwei.voll.sharpe;
  return { schema: "vu-quote-1", label: "Forschung, nicht zertifiziert", markt: eins, l1: { ...zwei, spy } };
}
export const REIHEN = Object.freeze(["FEDFUNDS", "GS10", "TB3MS", "BAA", "AAA", "UNRATE", "CPIAUCSL"]);
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), r = Object.fromEntries(REIHEN.map((k) => [k, monatlich(fs.readFileSync(path.join(arg("reihen"), k + ".csv"), "utf8"))]));
  const e = pruefen(r, markt(fs.readFileSync(arg("markt"), "utf8")), JSON.parse(fs.readFileSync(arg("kombi"), "utf8")).kurve); fs.writeFileSync(arg("out"), JSON.stringify(e, null, 1));
  const f = (x) => `${(x.jahr * 100).toFixed(1)} % Sharpe ${x.sharpe.toFixed(2)} tief ${(x.tief * 100).toFixed(1)}`;
  for (const [n, z] of [["MARKT 1965-2012", e.markt], ["L1 ab 2013", e.l1]]) { console.log(n, "voll", f(z.voll), z.spy ? "| S&P " + f(z.spy) : ""); for (const [k, x] of Object.entries(z.regeln)) console.log(" ", k, f(x), "Quote", x.quote.toFixed(2), "p", x.p.toFixed(3), x.pHolm?.toFixed(2) ?? "", x.haelften?.map((y) => y.toFixed(2)).join("/") ?? "", x.bestanden ? "BESTANDEN" : ""); }
}
