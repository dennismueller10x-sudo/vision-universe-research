#!/usr/bin/env node
/* Grosssuche Berichte, Teil 4: waehlt aus allen Kombinationen (gitter.c) auf den Lernjahren und prueft auf den Jahren danach.
   Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md.
   Aufruf: suche.mjs lauf --tafel=<ordner> --runde=0|1|2 --schatten=0..n --gitter=<programm> --out=<datei> [--rang=1000] [--von=1] [--branche=1] [--tiefe=4] [--faeden=4]
           suche.mjs fazit --ein=<ordner mit lauf-*.json> --out=<datei> */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { lesen } from "./tafel.mjs";

export const RUNDEN = Object.freeze([{ bis: 2015, test: [2016, 2018] }, { bis: 2018, test: [2019, 2021] }, { bis: 2021, test: [2022, 9999] }]);
/* Ziele: Rendite nach 1, 3, 6, 12 Monaten; "Gewinner" = mindestens verdreifacht nach 24 Monaten. */
export const ZIELE = Object.freeze([{ id: "1 Monat", h: 1, j: 0 }, { id: "3 Monate", h: 3, j: 1 }, { id: "6 Monate", h: 6, j: 2 }, { id: "12 Monate", h: 12, j: 3 }, { id: "Gewinner (mindestens verdreifacht in 24 Monaten)", h: 24, j: 4, gewinner: 2 }]);
export const REGELN = Object.freeze({ behalten: 20000, regeln: 100, ueberlappung: 0.5, minJeMonat: 4, minNamen: 5, minMonate: 0.6 });
const SCHNITTE = [[">=", 0.8, "oberstes Fünftel"], [">=", 0.5, "obere Hälfte"], ["<=", 0.2, "unterstes Fünftel"], ["<=", 0.5, "untere Hälfte"]], ok = (x) => x === x;
const EBENEN = 5, STUFEN = 2 ** EBENEN - 1;
/** Fester Zufall, damit jeder Lauf wiederholbar ist. */
export function zufall(seed) { let x = (seed * 2654435761 + 1013904223) >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
/** Zeilen einer Runde. teil: "lernen" oder "test". Grenze je Ziel: im Lernteil muss die Rendite vor dem ersten Testmonat abgeschlossen sein. */
export function zeilen(t, runde, rang, von = 1) {
  const M = t.meta.monate, jahr = (e) => +M[e].date.slice(0, 4), out = { lernen: [], test: [], ersterTest: M.findIndex((_, e) => jahr(e) >= runde.test[0]) };
  let z = 0; M.forEach((x, e) => { const l = jahr(e) <= runde.bis ? "lernen" : jahr(e) >= runde.test[0] && jahr(e) <= runde.test[1] ? "test" : null; if (l) for (let r = z; r < z + x.n; r++) if (t.rang[r] >= von && t.rang[r] <= rang) out[l].push([r, e]); z += x.n; });
  return out;
}
/** Bedingungen aus der Tafel; nur solche, die in den Lernjahren oft genug belegt sind. */
export function bedingungen(t, lern) {
  const { K, spalten, flaggen } = t.meta, out = [];
  spalten.forEach((name, j) => { if (flaggen.includes(name)) { out.push({ g: j, j, op: ">=", x: 0.5, text: name }); out.push({ g: j, j, op: "<=", x: 0.5, text: "nicht " + name }); } else for (const [op, x, w] of SCHNITTE) out.push({ g: j, j, op, x, text: name + ": " + w }); });
  const min = REGELN.minJeMonat * new Set(lern.map((x) => x[1])).size;
  return out.filter((b) => { let n = 0; for (const [r] of lern) if (trifft(t.P[r * K + b.j], b)) n++; return n >= min; });
}
export const trifft = (v, b) => (b.op === ">=" ? v >= b.x : v <= b.x);
/** Rendite-Zeile je Tafelzeile. Schatten > 0: je Monat fest vertauschte Titel (gleicher Partner ueber die Zeit), damit kein echter Zusammenhang bleibt. */
export function partner(t, schatten, rang, von = 1) {
  const N = t.meta.N, p = new Int32Array(N); for (let i = 0; i < N; i++) p[i] = i; if (!schatten) return p;
  const z = zufall(schatten), A = Float64Array.from({ length: t.meta.ids.length }, z), B = Float64Array.from({ length: t.meta.ids.length }, z); let z0 = 0;
  for (const x of t.meta.monate) { const ix = []; for (let r = z0; r < z0 + x.n; r++) if (t.rang[r] >= von && t.rang[r] <= rang) ix.push(r); const a = [...ix].sort((u, v) => A[t.S[u]] - A[t.S[v]]), b = [...ix].sort((u, v) => B[t.S[u]] - B[t.S[v]]); a.forEach((r, i) => { p[r] = b[i]; }); z0 += x.n; }
  return p;
}
/** Branche je Titel: SIC-Hauptgruppe (zwei Stellen); ohne SIC keine Branche. Der SIC-Code ist der heutige (Verschwundene: der letzte). */
export const branchen = (t) => t.meta.sic.map((x) => (/^\d{3,4}$/.test(x || "") ? Math.floor(+x / 100) : -1));
const MIN_BRANCHE = 5;
/** Mit feld (branchen(t)) zaehlt der Vorsprung zum Durchschnitt der eigenen Branche im selben Monat, nur bei mindestens fuenf Titeln.
    Werte je Ziel: Rendite minus Durchschnitt aller Titel des Monats (bei "Gewinner": 1 oder 0 minus Quote des Monats). NaN = nicht verwendbar. */
export function werte(t, liste, ziel, p, grenze = Infinity, feld = null) {
  const H = t.meta.horizonte.length, v = new Float32Array(liste.length).fill(NaN), sum = new Map(), key = (r, e) => (feld ? e * 1000 + feld[t.S[r]] : e);
  liste.forEach(([r, e], i) => { if (e + ziel.h > grenze || (feld && feld[t.S[r]] < 0)) return; const x = t.R[p[r] * H + ziel.j]; if (!ok(x)) return; v[i] = ziel.gewinner ? (x >= ziel.gewinner ? 1 : 0) : x; const s = sum.get(key(r, e)) || [0, 0]; s[0] += v[i]; s[1]++; sum.set(key(r, e), s); });
  liste.forEach(([r, e], i) => { if (ok(v[i])) { const s = sum.get(key(r, e)); v[i] = feld && s[1] < MIN_BRANCHE ? NaN : v[i] - s[0] / s[1]; } });
  return v;
}
const quantil = (a, q) => { const b = Float32Array.from(a).sort(); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; };
/** t-Wert der Monatsmittel; ueberlappende Zeitraeume zaehlen nur einmal (Monate durch Haltedauer). */
export function tWert(m, h) { const n = m.length; if (n < 2) return { mittel: null, t: null, monate: n }; const a = m.reduce((x, y) => x + y, 0) / n, s = Math.sqrt(m.reduce((x, y) => x + (y - a) ** 2, 0) / (n - 1)); return { mittel: a, t: s > 0 ? a / (s / Math.sqrt(Math.max(1, n / h))) : null, monate: n }; }
function monatsmittel(liste, treffer, v, minNamen, deckel = Infinity) { const je = new Map(); for (const i of treffer) if (ok(v[i])) { const e = liste[i][1], s = je.get(e) || [0, 0]; s[0] += Math.min(deckel, v[i]); s[1]++; je.set(e, s); } return new Map([...je].filter(([, s]) => s[1] >= minNamen).map(([e, s]) => [e, s[0] / s[1]])); }
export function lauf(t, { runde, schatten = 0, rang = 1000, von = 1, branche = false, gitter, tiefe = 4, faeden = 4, regeln = REGELN, minZeilen = 0 }) {
  const { K } = t.meta, z = zeilen(t, RUNDEN[runde], rang, von), feld = branche ? branchen(t) : null, L = z.lernen, T = z.test, B = bedingungen(t, L), p = partner(t, schatten, rang, von), W = Math.ceil(L.length / 64), lernMonate = new Set(L.map((x) => x[1])).size;
  const V = ZIELE.map((y) => werte(t, L, y, p, z.ersterTest, feld)), VT = ZIELE.map((y) => werte(t, T, y, p, Infinity, feld));
  const bit = (n) => new Uint32Array(n * W * 2), setze = (a, o, i) => { a[o * W * 2 + (i >>> 5)] |= 1 << (i & 31); }, bed = bit(B.length), gue = bit(ZIELE.length), ebe = bit(ZIELE.length * EBENEN), mu = new Float64Array(ZIELE.length), sd = new Float64Array(ZIELE.length), deckel = [];
  B.forEach((b, k) => { for (let i = 0; i < L.length; i++) if (trifft(t.P[L[i][0] * K + b.j], b)) setze(bed, k, i); });
  V.forEach((v, h) => {
    const da = v.filter(ok), lo = quantil(da, 0.02), hi = ZIELE[h].gewinner ? 1 : quantil(da, 0.98); deckel.push(hi); let s = 0, s2 = 0, n = 0;
    for (let i = 0; i < v.length; i++) if (ok(v[i])) { const q = ZIELE[h].gewinner ? (t.R[p[L[i][0]] * t.meta.horizonte.length + ZIELE[h].j] >= ZIELE[h].gewinner ? STUFEN : 0) : Math.round(STUFEN * Math.max(0, Math.min(1, (v[i] - lo) / (hi - lo)))); setze(gue, h, i); for (let e = 0; e < EBENEN; e++) if (q >> e & 1) setze(ebe, h * EBENEN + e, i); s += q; s2 += q * q; n++; }
    mu[h] = s / n; sd[h] = Math.sqrt(Math.max(1e-9, s2 / n - mu[h] ** 2));
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gitter-")), ein = path.join(dir, "ein"), aus = path.join(dir, "aus"), roh = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength), fd = fs.openSync(ein, "w");
  for (const a of [Int32Array.of(B.length, W, ZIELE.length, EBENEN), Int32Array.from(B, (b) => b.g), mu, sd, bed, gue, ebe]) { const b = roh(a); for (let o = 0; o < b.length; o += 1 << 28) fs.writeSync(fd, b.subarray(o, o + (1 << 28))); }
  fs.closeSync(fd);
  execFileSync(gitter, [ein, aus, 0, 1, tiefe, minZeilen || regeln.minJeMonat * lernMonate, regeln.behalten, faeden].map(String), { stdio: "ignore" });
  const b = fs.readFileSync(aus); let o = 8; const geprueft = Number(b.readBigInt64LE(0)), funde = ZIELE.map(() => []);
  for (let j = 0; j < ZIELE.length * 4; j++) { const n = b.readInt32LE(o); o += 4; for (let i = 0; i < n; i++, o += 16) funde[j >> 2].push([0, 1, 2, 3].map((k) => b.readInt16LE(o + 8 + 2 * k)).filter((c) => c >= 0)); }
  fs.rmSync(dir, { recursive: true });
  const schnitt = (feld, n, w, c) => { const out = []; for (let i = 0; i < w; i++) { let x = feld[c[0] * w + i]; for (let k = 1; k < c.length && x; k++) x &= feld[c[k] * w + i]; while (x) { const y = 31 - Math.clz32(x & -x); out.push(i * 32 + y); x &= x - 1; } } return out; };
  const WT = Math.ceil(T.length / 32), bedT = new Uint32Array(B.length * WT); B.forEach((q, k) => { for (let i = 0; i < T.length; i++) if (trifft(t.P[T[i][0] * K + q.j], q)) bedT[k * WT + (i >>> 5)] |= 1 << (i & 31); });
  const H = t.meta.horizonte.length;
  const ziele = ZIELE.map((y, h) => {
    const lm = [...new Set(L.filter((_, i) => ok(V[h][i])).map((x) => x[1]))].length;
    const gut = funde[h].map((c) => { const tr = schnitt(bed, L.length, W * 2, c), mm = monatsmittel(L, tr, V[h], regeln.minNamen, deckel[h]), w = [...mm.values()]; return w.length < regeln.minMonate * lm ? null : { c, ...tWert(w, y.h) }; }).filter((x) => x && x.t > 0).sort((a, d) => d.t - a.t);
    const wahl = [], marke = new Uint8Array(L.length);
    /* Trefferlisten erst hier und nur fuer gewaehlte Regeln behalten: alle zugleich sprengen bei 2.000 Titeln den Speicher. */
    for (const k of gut) { if (wahl.length >= regeln.regeln) break; const g = { ...k, tr: schnitt(bed, L.length, W * 2, k.c) }; let nah = false; for (const w of wahl) { for (const i of w.tr) marke[i] = 1; let s = 0; for (const i of g.tr) s += marke[i]; for (const i of w.tr) marke[i] = 0; if (s / (g.tr.length + w.tr.length - s) > regeln.ueberlappung) { nah = true; break; } } if (!nah) wahl.push(g); }
    /* Pruefjahre: jede Regel einzeln und die Mischung aller gewaehlten Regeln (Titel zaehlt so oft, wie Regeln ihn nennen). */
    const gew = new Float64Array(T.length), einzeln = wahl.map((g) => { const tr = schnitt(bedT, T.length, WT, g.c); for (const i of tr) gew[i]++; const x = tWert([...monatsmittel(T, tr, VT[h], 1).values()], y.h); return { regel: g.c.map((k) => B[k].text), lern: { mittel: g.mittel, t: g.t, monate: g.monate }, test: x }; });
    const je = new Map(); T.forEach(([r, e], i) => { if (!gew[i] || !ok(VT[h][i])) return; const s = je.get(e) || { w: 0, v: 0, r: 0, k: 0, n: 0, top: 0 }; const x = t.R[p[r] * H + y.j]; s.w += gew[i]; s.v += gew[i] * VT[h][i]; s.r += gew[i] * x; s.k += gew[i] * 2 * t.bps[r] / 1e4; s.n++; je.set(e, s); });
    const reihe = [...je].sort((a, d) => a[0] - d[0]).map(([e, s]) => ({ monat: t.meta.monate[e].date, vorsprung: s.v / s.w, rendite: s.r / s.w, kosten: s.k / s.w, spy: t.meta.monate[e].spy[y.j], titel: s.n }));
    return { ziel: y.id, h: y.h, kandidaten: gut.length, besterLernT: gut[0]?.t ?? null, einzelnVorn: einzeln.filter((x) => x.test.mittel > 0).length, einzeln, reihe };
  });
  return { schema: "vu-grosssuche-lauf-1", label: "Forschung, nicht zertifiziert", runde, schatten, rang, von, branche, tiefe, datenstand: t.meta.datenstand || null, bedingungen: B.length, lernZeilen: L.length, testZeilen: T.length, geprueft, ziele };
}
/** Block-Bootstrap einseitig: Anteil der Ziehungen, deren zentriertes Mittel den gemessenen Vorsprung erreicht. */
export function blockP(v, block, zuege = 4999) { const n = v.length; if (n < 2 * block) return null; const a = v.reduce((x, y) => x + y, 0) / n, z = zufall(20261227); let g = 1; for (let k = 0; k < zuege; k++) { let s = 0, m = 0; while (m < n) { const o = Math.floor(z() * n); for (let i = 0; i < block && m < n; i++, m++) s += v[(o + i) % n] - a; } if (s / n >= a) g++; } return g / (zuege + 1); }
export function fazit(laeufe) {
  if (new Set(laeufe.map((l) => JSON.stringify([l.rang, l.von, l.branche, l.datenstand]))).size > 1) throw new Error("Laeufe mit verschiedenem Datenstand oder Zuschnitt");
  const ketten = (sch) => ZIELE.map((y, h) => laeufe.filter((l) => l.schatten === sch).sort((a, b) => a.runde - b.runde).flatMap((l) => l.ziele[h].reihe)), echt = ketten(0), schatten = [...new Set(laeufe.map((l) => l.schatten))].filter((s) => s > 0).map(ketten), av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const ziele = ZIELE.map((y, h) => {
    const r = echt[h], g = !!y.gewinner, netto = r.map((x) => x.vorsprung - (g ? 0 : x.kosten)), jahre = [...new Set(r.map((x) => x.monat.slice(0, 4)))], x = tWert(netto, y.h), vj = jahre.filter((j) => av(netto.filter((_, i) => r[i].monat.startsWith(j))) > 0).length;
    const nullen = schatten.map((s) => tWert(s[h].map((q) => q.vorsprung - (g ? 0 : q.kosten)), y.h).mittel).filter((q) => q !== null);
    return { ziel: y.id, monate: r.length, vorsprungJeZeitraum: x.mittel, t: x.t, p: blockP(netto, y.h), pSchatten: nullen.length ? (1 + nullen.filter((q) => q >= x.mittel).length) / (1 + nullen.length) : null, schattenMittel: av(nullen), jahre: jahre.length, jahreVorn: vj, jeJahr: Object.fromEntries(jahre.map((j) => [j, +av(netto.filter((_, i) => r[i].monat.startsWith(j))).toFixed(4)])), rendite: av(r.map((q) => q.rendite)), spy: av(r.map((q) => q.spy).filter((q) => q !== null)), titelImMittel: av(r.map((q) => q.titel)),
      runden: laeufe.filter((l) => l.schatten === 0).sort((a, b) => a.runde - b.runde).map((l) => { const zz = l.ziele[h]; return { runde: l.runde, besterLernT: zz.besterLernT, besterLernTSchatten: laeufe.filter((q) => q.schatten > 0 && q.runde === l.runde).map((q) => q.ziele[h].besterLernT), regeln: zz.einzeln.length, einzelnVorn: zz.einzelnVorn, beste: zz.einzeln.slice(0, 10) }; }) };
  });
  const o = ziele.map((z, i) => [z.p ?? 1, i]).sort((a, b) => a[0] - b[0]); let v = 0; o.forEach(([p, i], k) => { v = Math.max(v, Math.min(1, p * (ziele.length - k))); ziele[i].pHolm = v; });
  for (const z of ziele) z.bestanden = z.vorsprungJeZeitraum > 0 && z.jahreVorn >= 0.6 * z.jahre && z.pHolm < 0.05 && z.pSchatten !== null && z.pSchatten <= 0.1 && z.runden.every((r) => r.einzelnVorn > r.regeln / 2);
  return { schema: "vu-grosssuche-1", label: "Forschung, nicht zertifiziert", geprueft: laeufe.reduce((a, l) => a + l.geprueft, 0), geprueftEcht: laeufe.filter((l) => !l.schatten).reduce((a, l) => a + l.geprueft, 0), bedingungen: laeufe.map((l) => l.bedingungen).reduce((a, b) => Math.max(a, b), 0), rang: laeufe[0].rang, von: laeufe[0].von, branche: laeufe[0].branche, schatten: schatten.length, ziele };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith("--" + n + "=")); return a ? a.slice(n.length + 3) : d; };
  if (process.argv[2] === "lauf") { const r = lauf(lesen(arg("tafel")), { runde: +arg("runde"), schatten: +arg("schatten", 0), rang: +arg("rang", 1000), von: +arg("von", 1), branche: arg("branche") === "1", tiefe: +arg("tiefe", 4), faeden: +arg("faeden", 4), gitter: arg("gitter") }); fs.writeFileSync(arg("out"), JSON.stringify(r)); console.log("SUCHE " + JSON.stringify({ ...r, ziele: r.ziele.map((z) => ({ ziel: z.ziel, besterLernT: z.besterLernT, regeln: z.einzeln.length, einzelnVorn: z.einzelnVorn })) })); }
  else if (process.argv[2] === "fazit") { const d = arg("ein"), r = fazit(fs.readdirSync(d, { recursive: true }).filter((f) => /lauf-[\w-]+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8")))); fs.writeFileSync(arg("out"), JSON.stringify(r, null, 1)); console.log("GROSSSUCHE " + JSON.stringify(r)); }
  else { console.error("lauf oder fazit"); process.exit(2); }
}
