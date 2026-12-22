#!/usr/bin/env node
/**
 * Weltprobe Teil 2: Aktienquote auf Tagesbasis (Trend, Schwankung, Monatswechsel). Protokoll §8. Forschung, nicht zertifiziert.
 *   node scripts/research/weltprobe/timing.mjs --phase dev|pruefen --data DIR --out DIR [--bp 5]
 */
import fs from 'node:fs';
import path from 'node:path';
import { unzipFirst, SOURCE } from '../longrun/french.mjs';
import { sleeve, nwT, bootP, holm, TURNOVER } from './engine.mjs';

const SELECTION = new URL('../../../docs/research/weltprobe/auswahl-quote.json', import.meta.url);
const KERN = new URL('../../../docs/research/weltprobe/auswahl.json', import.meta.url);
const FILES = {
  USA: { factors: 'F-F_Research_Data_Factors_daily', VAL: '25_Portfolios_5x5_Daily', OP: '25_Portfolios_ME_OP_5x5_daily' },
  ...Object.fromEntries([['Europa', 'Europe'], ['Japan', 'Japan'], ['Asien-Pazifik ohne Japan', 'Asia_Pacific_ex_Japan']].map(([k, r]) => [k, { factors: `${r}_3_Factors_Daily`, VAL: `${r}_25_Portfolios_ME_BE-ME_daily`, OP: `${r}_25_Portfolios_ME_OP_Daily` }])),
};
export function parseDaily(text) {
  const lines = text.split(/\r?\n/), h = lines.findIndex((l) => /^\s*,/.test(l)), cols = lines[h].split(',').slice(1).map((s) => s.trim().replace(/\s+/g, ' ').replace(/\bBO(?=\d)|(?<=Lo|Hi)BO\b/, 'OP')), out = new Map(cols.map((c) => [c, new Map()]));
  for (let i = h + 1; i < lines.length; i++) { const p = lines[i].split(',').map((s) => s.trim()); if (!/^\d{8}$/.test(p[0])) break; cols.forEach((c, k) => { const v = Number(p[k + 1]); if (Number.isFinite(v) && v > -99) out.get(c).set(p[0], v / 100); }); }
  return out;
}
async function table(dir, name) {
  const f = path.join(dir, name + '.zip');
  if (!fs.existsSync(f)) { const r = await fetch(SOURCE + name + '_CSV.zip'); if (!r.ok) throw new Error('DOWNLOAD ' + name + ' ' + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
  return parseDaily(unzipFirst(fs.readFileSync(f)));
}
async function load(files, dir, cut, kinds = []) {
  const F = await table(dir, files.factors), days = [...F.get('Mkt-RF').keys()].filter((d) => d <= cut), rf = days.map((d) => F.get('RF').get(d) ?? 0), mkt = days.map((d, i) => F.get('Mkt-RF').get(d) + rf[i]), t = {};
  for (const k of kinds) t[k] = await table(dir, files[k]);
  return { days, rf, mkt, t };
}

/** Bausteine je Handelstag i; alles aus Schlusskursen bis i-2 (Entscheidung zum Schluss i-2, Handel zum Schluss i-1, Rendite Tag i). */
export function signals(mkt, days, spans = [100, 150, 200, 250]) {
  const n = mkt.length, L = new Float64Array(n + 1), P = new Float64Array(n + 1), Q = new Float64Array(n + 1), R = new Float64Array(n + 1); L[0] = 1;
  for (let i = 0; i < n; i++) { L[i + 1] = L[i] * (1 + mkt[i]); P[i + 1] = P[i] + L[i + 1]; Q[i + 1] = Q[i] + mkt[i] ** 2; R[i + 1] = R[i] + mkt[i]; }
  const vol = (e, w) => Math.sqrt(Math.max(1e-12, (Q[e] - Q[e - w]) / w - ((R[e] - R[e - w]) / w) ** 2) * 252);
  const trend = Array(n).fill(null), v = Array(n).fill(null), hist = [];
  for (let i = 0; i < n; i++) {
    const e = i - 1; if (e < 252) continue;
    trend[i] = spans.filter((s) => L[e] >= (P[e] - P[e - s]) / s).length / spans.length;
    const now = (vol(e, 21) + vol(e, 63)) / 2; hist.push(now);
    let lo = 0; for (const x of hist.length > 2520 ? hist.slice(-2520) : hist) lo += x; v[i] = Math.min(4, (lo / Math.min(hist.length, 2520)) / now); // Zielschwankung = eigenes Mittel der letzten höchstens 10 Jahre
  }
  const tom = days.map((d, i) => { const m = d.slice(0, 6); if (i + 1 < n && days[i + 1].slice(0, 6) !== m) return 1; for (let k = 1; k <= 3; k++) if (i - k >= 0 && days[i - k].slice(0, 6) !== m) return 1; return 0; });
  return { trend, v, tom };
}
export function run(r, rf, s, { a, lo, k, m }, { cap = 2, band = 0.1, bp = 5, spread = 0.015 } = {}) {
  let e = null, sum = 0, cnt = 0, traded = 0; const out = r.map((x, i) => {
    if (x === null || x === undefined || s.trend[i] === null) return null;
    const want = Math.min(cap, k * (lo + (1 - lo) * s.trend[i]) * (a ? s.v[i] : 1) + m * s.tom[i]);
    let c = 0; if (e === null) e = want; else if (Math.abs(want - e) >= band) { c = Math.abs(want - e); e = want; }
    sum += e; cnt++; traded += c; return e * x + (1 - e) * rf[i] - Math.max(0, e - 1) * spread / 252 - c * bp / 1e4;
  });
  return { r: out, quote: sum / cnt, handel: traded / cnt * 252 };
}
/** Monatsweise verdichtete Log-Differenz, damit Statistik und Block-Bootstrap wie in Teil 1 gelten. */
export function versus(r, b, rf, days, from = '0', to = '9') {
  const mon = new Map(); let lr = 1, lb = 1, pr = 1, pb = 1, dr = 0, db = 0, n = 0, s1 = 0, s2 = 0, b1 = 0, b2 = 0, f = null, t = null;
  for (let i = 0; i < r.length; i++) {
    if (r[i] === null || b[i] === null || days[i] < from || days[i] > to) continue;
    f ??= days[i]; t = days[i]; lr *= 1 + r[i]; lb *= 1 + b[i]; pr = Math.max(pr, lr); pb = Math.max(pb, lb); dr = Math.min(dr, lr / pr - 1); db = Math.min(db, lb / pb - 1); n++;
    const x = r[i] - rf[i], y = b[i] - rf[i]; s1 += x; s2 += x * x; b1 += y; b2 += y * y;
    const m = days[i].slice(0, 6); mon.set(m, (mon.get(m) ?? 0) + Math.log((1 + r[i]) / (1 + b[i])));
  }
  const sh = (u, w) => { const mu = u / n; return mu / Math.sqrt(w / n - mu * mu) * Math.sqrt(252); }, d = [...mon.values()], y = d.length / 12;
  const cs = [0]; for (const x of d) cs.push(cs.at(-1) + x); let w = 0, tot = 0; for (let k = 120; k < cs.length; k++) { tot++; if (cs[k] > cs[k - 120]) w++; }
  return { from: f, to: t, cagr: lr ** (1 / y) - 1, markt: lb ** (1 / y) - 1, dd: dr, marktDD: db, sharpe: sh(s1, s2), marktSharpe: sh(b1, b2), t: nwT(d), win10y: tot ? w / tot : null, mon };
}
const GRID = [0, 1].flatMap((a) => [0, 0.5, 1].flatMap((lo) => [1, 1.5].flatMap((k) => [0, 0.5, 1].map((m) => ({ a, lo, k, m }))))).filter((g) => g.a || g.lo < 1 || g.k > 1 || g.m > 0);
const q = (x) => (x * 100).toFixed(1), line = (n, x) => console.log(n.padEnd(50), x.from, 'CAGR', q(x.cagr), 'gegen', q(x.markt), 'DD', q(x.dd), q(x.marktDD), 'Sh', x.sharpe.toFixed(2), x.marktSharpe.toFixed(2), 't', x.t.toFixed(2), '10J', x.win10y === null ? '-' : q(x.win10y));

async function dev(dir, out, bp) {
  const D = await load(FILES.USA, dir, '19931231'), s = signals(D.mkt, D.days);
  const rows = GRID.map((g) => { const x = run(D.mkt, D.rf, s, g, { bp }); return { g, quote: x.quote, handel: x.handel, h1: versus(x.r, D.mkt, D.rf, D.days, '0', '19591231'), h2: versus(x.r, D.mkt, D.rf, D.days, '19600101') }; });
  const ok = rows.filter((x) => [x.h1, x.h2].every((h) => h.dd >= h.marktDD)).sort((x, y) => Math.min(y.h1.cagr - y.h1.markt, y.h2.cagr - y.h2.markt) - Math.min(x.h1.cagr - x.h1.markt, x.h2.cagr - x.h2.markt));
  for (const x of ok.slice(0, 8)) { line(JSON.stringify(x.g) + ' 1926-59', x.h1); line(' '.repeat(6) + `Quote ${x.quote.toFixed(2)} Handel ${x.handel.toFixed(1)} 1960-93`, x.h2); }
  console.log('zulässig', ok.length, 'von', rows.length);
  fs.writeFileSync(path.join(out, 'auswahl-quote.json'), JSON.stringify({ schema: 'weltprobe-quote-1.0.0', regel: ok[0].g, cap: 2, band: 0.1, kreditaufschlag: 0.015, bp, devBis: '19931231', versuche: rows.length }, null, 1) + '\n');
}
async function pruefen(dir, out, bp) {
  const { regel } = JSON.parse(fs.readFileSync(SELECTION, 'utf8')), { kern } = JSON.parse(fs.readFileSync(KERN, 'utf8')), res = {}, act = { quote: [], beides: [] }, cells = {}, reihen = {};
  for (const [name, files] of Object.entries(FILES)) {
    const D = await load(files, dir, '9', kern.kinds), s = signals(D.mkt, D.days), from = name === 'USA' ? '19940101' : '0', cost = name === 'USA' ? (d) => (d < '20000101' ? 50 : 20) : (d) => (d < '20000101' ? 50 : 30);
    const to = kern.kinds.reduce((a, k) => a + TURNOVER[k], 0) / kern.kinds.length + 0.02, sl = kern.kinds.map((k) => sleeve(k, D.t[k], kern.band, D.days));
    const kr = D.days.map((d, i) => (sl.some((x) => x[i] === null) ? null : sl.reduce((a, x) => a + x[i], 0) / sl.length - to / 21 * cost(d) / 1e4));
    const A = run(D.mkt, D.rf, s, regel, { bp }), B = run(kr, D.rf, s, regel, { bp });
    const mean = Math.min(2, A.quote), fix = D.mkt.map((x, i) => (s.trend[i] === null ? null : mean * x + (1 - mean) * D.rf[i] - Math.max(0, mean - 1) * 0.015 / 252));
    const x = { quote: versus(A.r, D.mkt, D.rf, D.days, from), 'quote gegen konstante Quote gleicher Höhe': versus(A.r, fix, D.rf, D.days, from), beides: versus(B.r, D.mkt, D.rf, D.days, from), 'nur Kern (Tagesbasis)': versus(kr, D.mkt, D.rf, D.days, from) };
    for (const [k, v] of Object.entries(x)) line(name + ' ' + k, v); console.log('   mittlere Quote', A.quote.toFixed(2), 'Handel p. a.', A.handel.toFixed(1));
    if (name === 'USA') for (const k of ['quote', 'beides']) { const d = [...x[k].mon.values()]; cells[k + ' USA ab 1994'] = { ueberschussPa: x[k].cagr - x[k].markt, t: x[k].t, p: bootP(d) }; } else for (const k of ['quote', 'beides']) act[k].push(x[k].mon);
    res[name] = Object.fromEntries(Object.entries(x).map(([k, { mon, ...v }]) => [k, v])); res[name].mittlereQuote = A.quote;
    reihen[name] = Object.fromEntries(['quote', 'beides'].map((k) => [k, Object.fromEntries(x[k].mon)]));
  }
  for (const k of ['quote', 'beides']) { const ms = [...act[k][0].keys()].filter((m) => act[k].every((a) => a.has(m))), d = ms.map((m) => act[k].reduce((s, a) => s + a.get(m), 0) / 3); cells[k + ' international'] = { ueberschussPa: d.reduce((a, b) => a + b, 0) / d.length * 12, t: nwT(d), p: bootP(d) }; }
  const ks = Object.keys(cells), h = holm(ks.map((k) => cells[k].p)); ks.forEach((k, i) => { cells[k].holm = h[i]; }); console.log(cells);
  fs.writeFileSync(path.join(out, 'reihen-quote.json'), JSON.stringify(reihen));
  fs.writeFileSync(path.join(out, 'ergebnis-quote.json'), JSON.stringify({ schema: 'weltprobe-quote-ergebnis-1.0.0', label: 'Forschung, nicht zertifiziert', bp, regel, zellen: cells, regionen: res }, null, 1));
}
if (import.meta.url === `file://${process.argv[1]}`) { const a = {}; for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].slice(2)] = process.argv[i + 1]; if (!a.data || !a.out) throw new Error('--data --out'); fs.mkdirSync(a.out, { recursive: true }); await (a.phase === 'dev' ? dev : pruefen)(a.data, a.out, Number(a.bp ?? 5)); }
