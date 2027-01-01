#!/usr/bin/env node
/* Grosssuche Berichte, Teil 2: eine Tafel aus Titel-Monaten mit allen Merkmalen (Berichte, Quartalszahlen, Kurs, Quant, Trader-Muster,
   Marktlage) und den Renditen danach. Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md. Enthaelt lizenzierte Kursableitungen,
   deshalb nur in die private Ablage. Aufruf wie backtest2/merkmale.mjs, dazu --texte, --quartale, [--kunden]. */
import fs from "node:fs";
import path from "node:path";
import { monthEnds, forwardReturn, loadInputs, parseArgs, pctRank } from "../backtest2/merkmale.mjs";
import { crossSections, SIGNALS } from "../backtest2/faktor-wf.mjs";
import { patternFlags, PATTERN_AT } from "../backtest2/trader-wf.mjs";
import { sideBps } from "../backtest2/engine.mjs";
import { valueAt } from "../backtest2/search.mjs";
import { sichtbar as textAm } from "../berichte/textstudie.mjs";
import { sichtbar as kundenAm, rueck } from "../berichte/domino.mjs";
import { verzeichnis, kunden } from "../berichte/kunden.mjs";

export const HORIZONTE = Object.freeze([1, 3, 6, 12, 24]);
export const TEXT = Object.freeze(["aehnlich", "aehnlichMda", "aehnlichRisiko", "neueRisiken", "last", "laenge"]);
/* Kennzeichen (0/1) werden nicht in Raenge umgerechnet. */
export const FLAGGEN = Object.freeze(["umsatzWende", "rekordUmsatz", "gewinnWende", "ersterGewinn", "fcfWende", "zweifel", "schwaeche", "spyTrend", "breite"]);
export const EIGENE = Object.freeze(["reaktion", "rs1", "rs3", "preis2j", "geschaeftVorKurs1", "geschaeftVorKurs2", "umsatzStoss", "tief3j", "hoch3j", "ruhe", "alterMeldung"]);
const isNum = (x) => typeof x === "number" && Number.isFinite(x), TAG = 864e5;
/** Juengste Quartalsmeldung vor dem Stichtag, hoechstens 200 Tage alt; Zeilen aus Jahresberichten (Marke "J", nur breite Tafel) hoechstens 430. */
export function meldung(ev, date) {
  let r = null;
  for (const e of ev || []) if (e[0] < date && (!r || e[0] > r[0])) r = e;
  return r && (Date.parse(date) - Date.parse(r[0])) / TAG <= (r.at(-1) === "J" ? 430 : 200) ? r : null;
}
const suche = (dates, d) => { let a = 0, b = dates.length; while (a < b) { const c = (a + b) >> 1; if (dates[c] < d) a = c + 1; else b = c; } return a; };
/** Kursmerkmale der Grosssuche, nur mit Kursen bis t. */
export function eigene(m, s, t, ends, e, q, ix) {
  const c = (k) => m.c[s * m.T + k], out = {}, mon = (n) => (e >= n ? rueck(m, s, ends[e - n], t) : null), spy = (n) => (e >= n ? m.spyClose[t] / m.spyClose[ends[e - n]] - 1 : null);
  for (const [k, n] of [["rs1", 1], ["rs3", 3]]) { const a = mon(n), b = spy(n); out[k] = isNum(a) && isNum(b) ? a - b : null; }
  const p1 = mon(12), p2 = mon(24); out.preis2j = p2;
  /* "Das Geschaeft laeuft der Aktie voraus": Umsatzwachstum (log) minus Kursanstieg (log) ueber ein und zwei Jahre. */
  const u1 = q?.[ix.ttmUmsatz1], u2 = q?.[ix.ttmUmsatz2];
  out.geschaeftVorKurs1 = isNum(u1) && isNum(p1) ? u1 - Math.log(1 + p1) : null; out.geschaeftVorKurs2 = isNum(u2) && isNum(p2) ? u2 - Math.log(1 + p2) : null;
  const a0 = m.adv[s * m.T + t], a1 = e >= 6 ? m.adv[s * m.T + ends[e - 6]] : NaN; out.umsatzStoss = a0 > 0 && a1 > 0 ? a0 / a1 : null;
  let hi = 0, lo = Infinity, n = 0; for (let k = Math.max(0, t - 755); k <= t; k++) { const x = c(k); if (x > 0) { if (x > hi) hi = x; if (x < lo) lo = x; n++; } }
  out.hoch3j = n > 500 ? c(t) / hi : null; out.tief3j = n > 500 ? c(t) / lo : null;
  let h = 0, l = Infinity, z = 0; for (let k = Math.max(0, t - 62); k <= t; k++) { const x = c(k); if (x > 0) { if (x > h) h = x; if (x < l) l = x; z++; } } out.ruhe = z > 50 ? -(h / l - 1) : null;
  if (q) {
    /* Reaktion auf die Meldung: Schluss am Tag davor bis zwei Sitzungen nach dem Einreichungstag, gegen SPY; nur, wenn das schon vorbei ist. */
    const f = suche(m.dates, q[0]), v = f - 1, d = f + 2; if (v >= 0 && d <= t && c(v) > 0 && c(d) > 0) out.reaktion = c(d) / c(v) - m.spyClose[d] / m.spyClose[v];
    out.alterMeldung = (Date.parse(m.dates[t]) - Date.parse(q[0])) / TAG;
  }
  return out;
}
export function tafel(m, bundleOf, cikOf, { texte, quartale, zulieferer = null, titelOf = null, from = 2010, universe = { maxRank: 2000, minPrice: 5 }, bench }) {
  const xs = crossSections(m, bundleOf, { from, universe, openLast: true }), flags = patternFlags(m, xs), alle = monthEnds(m.dates, 2007), pos = new Map(alle.map((t, i) => [t, i]));
  const Q = quartale.merkmale, ix = Object.fromEntries(Q.map((k, i) => [k, i + 2])), muster = Object.keys(PATTERN_AT), dom = zulieferer ? ["D1", "D2", "D3"] : [];
  const stetig = [...Q.filter((k) => !FLAGGEN.includes(k)), ...TEXT, ...EIGENE, ...dom], spalten = [...SIGNALS.map((x) => x[0]), ...stetig, ...FLAGGEN, ...muster.map((x) => "M_" + x)], K = spalten.length;
  const N = xs.reduce((a, x) => a + x.s.length, 0), P = new Float32Array(N * K).fill(NaN), roh = new Float32Array(N * stetig.length).fill(NaN), R = new Float32Array(N * HORIZONTE.length).fill(NaN), S = new Int32Array(N), rang = new Int32Array(N), bps = new Float32Array(N), monate = [];
  let z0 = 0;
  xs.forEach((x, e) => {
    const g = pos.get(x.t), n = x.s.length, date = x.date, kurs = new Map(), F = [];
    const kunde = (cik) => { if (!kurs.has(cik)) { let b = null; for (const s of titelOf(cik) || []) if (m.c[s * m.T + x.t] > 0 && (b === null || m.adv[s * m.T + x.t] > m.adv[b * m.T + x.t])) b = s; kurs.set(cik, b === null ? null : [rueck(m, b, alle[g - 1], x.t), rueck(m, b, alle[g - 3], x.t)]); } return kurs.get(cik); };
    for (let r = 0; r < n; r++) {
      const s = x.s[r], cik = cikOf(s), q = meldung(quartale.firmen[cik], date), t = textAm(texte.get(cik), date), f = { ...eigene(m, s, x.t, alle, g, q, ix) };
      if (q) for (const k of Q) f[k] = q[ix[k]];
      if (t) { for (const k of TEXT) f[k] = t[k]; f.zweifel = t.zweifel ? 1 : 0; f.schwaeche = t.schwaeche ? 1 : 0; }
      if (zulieferer) { const k = kundenAm(zulieferer.get(cik), date)?.k.map(([c]) => kunde(c)).filter(Boolean) || [], av = (j) => { const a = k.map((y) => y[j]).filter(isNum); return a.length ? a.reduce((p, y) => p + y, 0) / a.length : null; }; f.D1 = av(0); f.D2 = av(1); const eig = rueck(m, s, alle[g - 1], x.t); f.D3 = isNum(f.D1) && isNum(eig) ? f.D1 - eig : null; }
      f.spyTrend = x.filterOn ? 1 : 0; F.push(f);
      S[z0 + r] = s; rang[z0 + r] = x.rank[r]; bps[z0 + r] = sideBps(x.adv[r]);
      HORIZONTE.forEach((h, j) => { if (g + h < alle.length) { const v = forwardReturn(m, s, x.t, alle[g + h]); if (isNum(v)) R[(z0 + r) * HORIZONTE.length + j] = v; } });
    }
    const jS = spalten.indexOf("sma200"); let ueber = 0, da = 0;
    for (let r = 0; r < n; r++) { const v = m.sma200[x.s[r] * m.T + x.t]; if (v > 0 && x.rank[r] <= 1000) { da++; if (m.c[x.s[r] * m.T + x.t] > v) ueber++; } }
    for (const f of F) f.breite = da && ueber / da >= 0.5 ? 1 : 0;
    if (jS < 0) throw new Error("Spalte fehlt");
    for (let j = 0; j < x.K; j++) for (let r = 0; r < n; r++) P[(z0 + r) * K + j] = x.P[r * x.K + j];
    stetig.forEach((k, j) => { const p = pctRank(F.map((f) => (isNum(f[k]) ? f[k] : null))); for (let r = 0; r < n; r++) { if (isNum(p[r])) P[(z0 + r) * K + x.K + j] = p[r]; if (isNum(F[r][k])) roh[(z0 + r) * stetig.length + j] = F[r][k]; } });
    FLAGGEN.forEach((k, j) => { for (let r = 0; r < n; r++) if (isNum(F[r][k])) P[(z0 + r) * K + x.K + stetig.length + j] = F[r][k]; });
    muster.forEach((k, j) => { for (let r = 0; r < n; r++) P[(z0 + r) * K + x.K + stetig.length + FLAGGEN.length + j] = flags[k][e][r]; });
    monate.push({ date, n, spy: HORIZONTE.map((h) => (g + h < alle.length ? valueAt(bench.SPY, m.dates[alle[g + h]]) / valueAt(bench.SPY, date) - 1 : null)) });
    z0 += n;
  });
  return { meta: { schema: "vu-grosstafel-1", label: "Forschung, nicht zertifiziert", N, K, spalten, stetig, flaggen: [...FLAGGEN, ...muster.map((x) => "M_" + x)], horizonte: HORIZONTE, monate, ids: m.ids }, P, roh, R, S, rang, bps };
}
export const BREIT = Object.freeze({ maxRank: 1e9, minPrice: 1 });
export const TEILE = Object.freeze({ P: Float32Array, roh: Float32Array, R: Float32Array, S: Int32Array, rang: Int32Array, bps: Float32Array });
export function schreiben(dir, t) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(t.meta)); for (const k of Object.keys(TEILE)) fs.writeFileSync(path.join(dir, k + ".bin"), new Uint8Array(t[k].buffer, t[k].byteOffset, t[k].byteLength)); }
export function lesen(dir) { const t = { meta: JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")) }; for (const [k, A] of Object.entries(TEILE)) { const b = fs.readFileSync(path.join(dir, k + ".bin")); t[k] = new A(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } return t; }
async function main() {
  const a = parseArgs(process.argv), arg = (n) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : null; };
  const teile = (dir) => { const je = new Map(); for (const f of fs.readdirSync(dir).filter((x) => /^teil-\d+\.json$/.test(x))) for (const [c, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).firmen)) je.set(c, v); return je; };
  const texte = new Map([...teile(arg("texte"))].map(([c, v]) => [c, v.zeilen])), quartale = JSON.parse(fs.readFileSync(arg("quartale"), "utf8"));
  if (texte.size < 5000 || Object.keys(quartale.firmen).length < 3000) throw new Error("Zu wenige Firmen: " + texte.size + " Texte, " + Object.keys(quartale.firmen).length + " mit Quartalszahlen");
  let zulieferer = null;
  if (arg("kunden")) {
    const firmen = teile(arg("kunden")), V = verzeichnis([...firmen].map(([cik, v]) => ({ cik, namen: v.namen })), new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../berichte/alltagswoerter.json"), "utf8"))));
    zulieferer = new Map([...firmen].map(([cik, v]) => [cik, v.zeilen.map((z) => ({ e: z.e, k: kunden(z.k, V, cik) }))]));
  }
  /* Der letzte Monatsschluss kommt mit, auch wenn seine Renditen noch offen sind (Mitlauf, kombi.mjs --mitlauf). */
  a.latest = true; a.fundIndex = arg("fund-index") || "index.json"; a.abSprung = process.argv.includes("--breit"); a.bis = arg("bis"); /* Vergleichslauf zu einem frueheren Monatsschluss */ const { m, bench, diagnostics, bundleOf, cikOf } = loadInputs(a), titel = new Map();
  for (let s = 0; s < m.S; s++) { const c = cikOf(s); if (c) (titel.get(c) || titel.set(c, []).get(c)).push(s); }
  /* --breit: alle Titel ab 1 Dollar, nur fuer die Anzeige des Berichts-Scores (PROTOKOLL.md, Folgetest T). Die Tafel der Studien bleibt bei Rang 1 bis 2.000. */
  const breit = process.argv.includes("--breit"), t = tafel(m, bundleOf, cikOf, { texte, quartale, zulieferer, titelOf: (c) => titel.get(c), bench, ...(breit ? { universe: BREIT } : {}) }); t.meta.breit = breit; if (breit && quartale.gruppe) t.meta.gruppe = m.ids.map((_, i) => quartale.gruppe[cikOf(i)] || null); t.meta.datenstand = diagnostics.dataFingerprint;
  /* Branche (SIC der SEC, heutiger bzw. letzter Stand) je Titel in der Reihenfolge von meta.ids. */
  const F = JSON.parse(fs.readFileSync(path.join(a.fundamentals, a.fundIndex), "utf8")).issuers; t.meta.sic = m.ids.map((_, i) => F[cikOf(i)]?.sic || null);
  if (t.meta.sic.filter(Boolean).length < 0.7 * m.S) throw new Error("Zu wenige Titel mit Branche: " + t.meta.sic.filter(Boolean).length + " von " + m.S);
  schreiben(a.out, t);
  const deckung = Object.fromEntries(t.meta.spalten.map((k, j) => { let n = 0; for (let r = 0; r < t.meta.N; r++) if (t.P[r * t.meta.K + j] === t.P[r * t.meta.K + j]) n++; return [k, +(n / t.meta.N).toFixed(2)]; }));
  console.log("TAFEL " + JSON.stringify({ zeilen: t.meta.N, spalten: t.meta.K, monate: t.meta.monate.length, von: t.meta.monate[0].date, bis: t.meta.monate.at(-1).date, deckung }));
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) await main();
